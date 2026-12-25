// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Food customers (takeaway at the hatch)
// ═══════════════════════════════════════════════════════════════
// A customer of a food business walks to the hatch (or waits beside it
// while it is busy), orders from the cashier or a cook, steps aside while
// the food is made, then collects, pays and leaves. They leave without
// buying when nothing they want can be made, when the business closes, or
// when the wait runs out; food already cooking for them is wasted.
// A customer whose character has no walk cycle (`fixed`) appears at a free
// counter or window spot instead, orders, waits there, pays and fades out.
//
// A service business (kitchen.seated) seats the customer in a free chair
// while they are served; they then pay at the counter.
//
// States: arriving → [queuing] → at_hatch → ordering → waiting_food
//         → [to_collect] → collecting → leaving → fading_out → gone
// fixed:  at_hatch → ordering → waiting_food → collecting → fading_out → gone

import { G } from './game.js';
import { TOWNSHIP_WORLD } from './world-config.js';
import { Visitor } from './visitor.js';
import { characterLibrary } from './character-anim.js';
import { pickCustomerProfile, rollBudgetCents } from './customer.js';
import { chooseFoodOrder, reservedUnits, menuItem } from './kitchen.js';
import { isOperational } from './empire.js';
import { slowFor } from './equipment.js';
import { formatMoney } from './format.js';
import { fromCents } from './inventory.js';
import {
  fill, pick, foodLedger, orderTaker, orderTakers, menuAvailability, ordersFor, takeOrder, collectOrder,
  cancelOrder, loseSale,
} from './food.js';

const QUEUE_CHECK_TICKS = 12;
// Waiting spots a queuing customer leaves free, so someone whose food is
// cooking can step aside and clear the hatch for the next order.
const FOOD_WAIT_KEPT = 2;
const WAIT_STATES = new Set(['queuing', 'at_hatch', 'ordering', 'waiting_food', 'to_collect']);

function canWalk(id) {
  return !characterLibrary.ready || !!characterLibrary.info(id)?.states?.walk;
}

function hasPose(id) {
  return characterLibrary.ready && !!characterLibrary.info(id);
}

// The serving role's turn-length multiplier (a cashier is quicker than a cook).
// The order taker's speed, slowed by worn serving equipment (equipment.js).
function pauseMult(def, taker, key) {
  const id = taker?.businessId || def.id;
  return ((taker && def.staff[taker.roleKey]?.[key]) || 1) * slowFor(id, 'service');
}

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

// "2 × quarter kota and a cold drink"
function describe(def, items) {
  const names = items.map(it => {
    const m = menuItem(def, it.id);
    return it.qty > 1 ? `${it.qty} × ${m.name.toLowerCase()}` : (m.spoken || m.name.toLowerCase());
  });
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';
}

export class FoodCustomer extends Visitor {
  // fixed: appears at a spot instead of walking in (no walk cycle).
  constructor(businessId, def, room, profile, fixed = false) {
    super('diner', room.typeKey);
    const c = def.customers;
    this.fixed = fixed;
    this.businessId = businessId;
    this.def = def;
    this.targetRoom = room;
    this.streetEntries = TOWNSHIP_WORLD.plan.premisesLayouts?.[room.layoutKey]?.customerEntries;
    this.shopper = true;
    this.characterId = profile.characterId;
    this.likes = profile.likes || {};
    this.itemCount = randInt(...(profile.items || [1, 1]));
    this.budgetCents = rollBudgetCents(profile, Math.random, c.budgetMult || 1);
    this.speed *= c.walkSpeedMult * (profile.speed || 1);
    this.patienceMax = c.patienceTicks * (profile.patience || 1);
    this.patienceLeft = this.patienceMax;
    this.alpha = 0;
    this.order = null;
    this.spot = null;
    this.spotKind = null;
    this.replied = false;
    this.state = 'arriving';
  }

  get patienceVisible() {
    return WAIT_STATES.has(this.state);
  }

  _spotTaken(pos) {
    return G.visitors.some(o => o !== this && o.state !== 'gone' && o.spot && o.spot.x === pos.x && o.spot.y === pos.y);
  }

  _freeSpot(kind) {
    const room = this.targetRoom;
    const list = kind === 'hatch' ? room.customerPositions : kind === 'static' ? room.staticPositions
      : kind === 'seat' ? room.seatPositions : room.waitPositions;
    return (list || []).find(p => !this._spotTaken(p)) || null;
  }

  // A free counter spot goes to the waiting customer nearest it: one
  // farther back would hold it for the whole walk while others stand by.
  _nearerQueuer(pos) {
    const d = (o) => Math.abs(o.x - pos.x) + Math.abs(o.y - pos.y);
    const mine = d(this);
    return G.visitors.some(o => o !== this && o.businessId === this.businessId && o.state === 'queuing' && d(o) < mine);
  }

  // Where a booked customer steps aside: in a shop served in chairs, the
  // free waiting spot nearest a chair, so the walk that holds a chair is short.
  _asideSpot() {
    const seats = this.def.kitchen.seated ? this.targetRoom.seatPositions || [] : [];
    if (!seats.length) return this._freeSpot('wait');
    const free = (this.targetRoom.waitPositions || []).filter(p => !this._spotTaken(p));
    const near = (p) => Math.min(...seats.map(s => Math.max(Math.abs(s.x - p.x), Math.abs(s.y - p.y))));
    return free.sort((a, b) => near(a) - near(b))[0] || null;
  }

  _at(pos) {
    return !!pos && Math.round(this.x) === pos.x && Math.round(this.y) === pos.y;
  }

  // Reserves a spot and walks there; false when it cannot be reached.
  _goTo(pos, kind) {
    this.spot = pos;
    this.spotKind = kind;
    const hatch = this.targetRoom.customerPositions[0];
    this.faceTile = kind === 'hatch' || kind === 'seat' ? { x: pos.x, y: pos.y - 1 } : hatch ? { x: hatch.x, y: hatch.y - 1 } : null;
    return this._at(pos) || this.moveTo(pos.x, pos.y);
  }

  // Walks in from the street towards the hatch without holding a spot: the
  // walk is long, and a held hatch would turn away customers already queuing.
  _approach(pos) {
    this.spot = null;
    this.spotKind = 'approach';
    this.faceTile = { x: pos.x, y: pos.y - 1 };
    return this._at(pos) || this.moveTo(pos.x, pos.y);
  }

  // At the hatch area: a free hatch spot, else a place to wait, else queue on the spot.
  _claimOnArrival() {
    const hatch = this._freeSpot('hatch');
    if (hatch && this._goTo(hatch, 'hatch')) {
      if (this._at(hatch)) this._setState('at_hatch');
      return;
    }
    const free = (this.targetRoom.waitPositions || []).filter(p => !this._spotTaken(p));
    const wait = free.length > FOOD_WAIT_KEPT ? free[0] : null;
    if (wait) this._goTo(wait, 'wait');
    else { this.spot = null; this.spotKind = null; }
    this._setState('queuing');
    if (Math.random() < 0.4) this.say(pick(this.def.strings.customerQueue), 80);
  }

  _setState(state) {
    this.state = state;
    this.stateTimer = 0;
  }

  // Leaves without buying; food cooking for them is wasted.
  _giveUp(reason, line) {
    if (this.order) {
      cancelOrder(this.order);
      this.order = null;
    }
    loseSale(this.businessId, reason);
    if (line) this.say(line, 110);
    this.leave(false);
  }

  _wait(dt) {
    this.patienceLeft -= dt;
    this.patience = Math.max(0, this.patienceLeft / this.patienceMax);
    if (this.patienceLeft > 0) return false;
    this._giveUp('impatient', pick(this.def.strings.customerImpatient));
    return true;
  }

  // At the hatch with someone to serve them: decide, order, and hear the price.
  _placeOrder(taker) {
    const def = this.def;
    const L = foodLedger(this.businessId);
    const available = menuAvailability(this.businessId).filter(m => m.onMenu).map(m => m.item.id);
    const choice = chooseFoodOrder(def, L, {
      likes: this.likes, budgetCents: this.budgetCents, count: this.itemCount, available,
      reserved: reservedUnits(def, ordersFor(this.businessId)),
    });
    if (choice.reason !== 'ok') {
      const about = choice.missing.length ? choice.missing : choice.wanted;
      const fallback = Object.keys(this.likes).filter(id => menuItem(def, id)).slice(0, 1);
      const named = describe(def, (about.length ? about : fallback).map(id => ({ id, qty: 1 })));
      if (choice.reason === 'out_of_stock') taker.say(pick(def.strings.cookSoldOut), 100);
      this._giveUp(choice.reason, fill(pick(def.strings.customerNothing), { items: named }));
      return;
    }
    this.order = takeOrder(this.businessId, this.id, choice.items);
    this.say(fill(pick(def.strings.customerOrder), { items: describe(def, choice.items) }), 90);
    this.replied = false;
    this.taker = taker;
    this._setState('ordering');
  }

  update(dt, visitors) {
    Visitor._allVisitors = visitors || [];
    this.frame += dt;
    this.stateTimer += dt;
    if (this.speechTimer > 0) {
      this.speechTimer -= dt;
      if (this.speechTimer <= 0) this.speech = null;
    }
    const fade = this.def.customers.fadeTicks || 1;
    if (this.state === 'fading_out') this.alpha = Math.max(0, this.alpha - dt / fade);
    else if (this.alpha < 1) this.alpha = Math.min(1, this.alpha + dt / fade);
    this._tickMovement(dt);
    const walking = this.pathIdx < this.path.length;
    this.bobY = walking ? Math.sin(this.frame * 0.15) * 1.5 : this.bobY * 0.9;

    const done = this.state === 'leaving' || this.state === 'fading_out' || this.state === 'gone';
    if (!done && !isOperational(this.businessId)) {
      this._giveUp('closed', pick(this.def.strings.closed));
      return;
    }

    const def = this.def;
    switch (this.state) {
      case 'arriving': {
        if (walking) break;
        if (this.spotKind === 'approach') this._claimOnArrival();
        else if (this.spotKind === 'hatch' && this._at(this.spot)) this._setState('at_hatch');
        else {
          this._setState('queuing');
          if (Math.random() < 0.4) this.say(pick(def.strings.customerQueue), 80);
        }
        break;
      }
      case 'queuing': {
        if (this._wait(dt) || walking) break;
        if (this.stateTimer < QUEUE_CHECK_TICKS) break;
        this.stateTimer = 0;
        const hatch = this._freeSpot('hatch');
        if (hatch && !this._nearerQueuer(hatch) && this._goTo(hatch, 'hatch')) this._setState('arriving');
        break;
      }
      case 'at_hatch': {
        if (this._wait(dt)) break;
        // Each person taking orders serves one customer at a time.
        const takers = orderTakers(this.businessId, this.targetRoom);
        const busy = new Set(G.visitors.filter(o => o !== this && o.businessId === this.businessId && o.state === 'ordering').map(o => o.taker));
        const taker = takers.find(a => !busy.has(a));
        if (taker) this._placeOrder(taker);
        break;
      }
      case 'ordering': {
        const taker = this.taker && G.agents.includes(this.taker) ? this.taker : orderTaker(this.businessId, this.targetRoom);
        const m = pauseMult(def, taker, 'orderPauseMult');
        const [orderPause, replyPause] = def.customers.orderPauses.map(t => t * m);
        if (this._wait(dt)) break;
        if (!this.replied && this.stateTimer >= orderPause) {
          this.replied = true;
          const total = formatMoney(fromCents(this.order.totalCents), { cents: true });
          const lines = def.staff[taker?.roleKey]?.takesOrders ? def.strings.cashierReply : def.strings.cookReply;
          if (taker) taker.say(fill(pick(lines), { total }), 90);
        }
        if (this.stateTimer >= orderPause + replyPause) {
          // Step aside so the next customer can order, unless the food is
          // already on: walking aside and back holds the hatch longer than
          // the cooking. A fixed customer waits where they are.
          const aside = this.fixed || this.order.state !== 'queued' ? null : this._asideSpot();
          if (aside) this._goTo(aside, 'wait');
          this._setState('waiting_food');
        }
        break;
      }
      case 'waiting_food': {
        if (this._wait(dt)) break;
        const o = this.order;
        if (o.state === 'failed') {
          const taker = orderTaker(this.businessId, this.targetRoom);
          if (taker) taker.say(pick(def.strings.cookSoldOut), 100);
          this._giveUp('out_of_stock', null);
          break;
        }
        // A service is done in a chair: the customer takes a free chair as
        // soon as they have booked, so the barber does not wait for the walk,
        // and the work begins when they are in the seat.
        if ((o.state === 'cooking' || o.state === 'queued') && def.kitchen.seated && !this.fixed && this.spotKind !== 'seat') {
          const seat = this._freeSpot('seat');
          if (seat) this._goTo(seat, 'seat');
        }
        if (this.fixed || (this.spotKind === 'seat' && !walking && this._at(this.spot))) o.seated = true;
        if (o.state !== 'ready' || walking) break;
        // A seated customer pays in the chair: walking back to the counter
        // would hold the chair until a counter spot frees, and new bookings
        // hold the counter until a chair frees.
        const seatedHere = this.spotKind === 'seat' && this._at(this.spot);
        if (this.fixed || seatedHere || (this.spotKind === 'hatch' && this._at(this.spot))) { this._setState('collecting'); break; }
        const hatch = this._freeSpot('hatch');
        if (hatch && this._goTo(hatch, 'hatch')) this._setState('to_collect');
        break;
      }
      case 'to_collect': {
        if (this._wait(dt) || walking) break;
        this._setState('collecting');
        break;
      }
      case 'collecting': {
        const m = pauseMult(def, orderTaker(this.businessId, this.targetRoom), 'collectPauseMult');
        if (this.stateTimer < def.customers.collectPause * m) break;
        const r = collectOrder(this.order, this);
        this.order = null;
        if (r.ok) {
          this.say(pick(def.strings.customerCollect), 100);
          this.leave(true);
        } else {
          this._giveUp('impatient', null);
        }
        break;
      }
      case 'leaving': {
        if (!walking) this._setState('fading_out');
        break;
      }
      case 'fading_out': {
        if (this.alpha <= 0) this.state = 'gone';
        break;
      }
    }
  }

  leave(happy) {
    this.state = this.fixed ? 'fading_out' : 'leaving';
    this.stateTimer = 0;
    this.spot = null;
    this.spotKind = null;
    this.faceTile = null;
    this.converted = !!happy;
    if (!this.fixed) this._walkToStreetExit(this.streetEntries);
  }
}

// A static-only character of this premises level appears at a free counter
// or window spot. null when none is free or every one is already here.
function spawnFixedCustomer(businessId, def, room, roster, active) {
  if (!room.staticPositions?.length) return null;
  const profile = pickCustomerProfile(roster, active, Math.random, hasPose, def.customers.maxSameCharacter || 1);
  if (!profile) return null;
  const v = new FoodCustomer(businessId, def, room, profile, true);
  const spot = v._freeSpot('static');
  if (!spot) return null;
  v.x = spot.x;
  v.y = spot.y;
  v.spot = spot;
  v.spotKind = 'hatch';
  v.faceTile = { x: spot.x, y: spot.y - 1 };
  v.state = 'at_hatch';
  G.visitors.push(v);
  return v;
}

// A roster character not already on the map walks in from the street; at
// a premises level with a static cast, staticShare of arrivals appear at a
// spot instead (falling back to a walker when no spot is free).
export function spawnFoodCustomer(businessId, def, room) {
  const c = def.customers;
  const active = new Map();
  for (const o of G.visitors) {
    if (o.state !== 'gone' && o.characterId) active.set(o.characterId, (active.get(o.characterId) || 0) + 1);
  }
  const level = def.premises?.level || 1;
  const statics = (c.staticRoster || []).filter(p => (p.minLevel || 1) <= level);
  if (statics.length && Math.random() < (c.staticShare || 0)) {
    const v = spawnFixedCustomer(businessId, def, room, statics, active);
    if (v) return v;
  }
  const profile = pickCustomerProfile(c.roster, active, Math.random, canWalk, c.maxSameCharacter || 1);
  if (!profile) return null;
  const v = new FoodCustomer(businessId, def, room, profile);
  if (!v.spawnAtStreet(v.streetEntries)) return null;
  const hatch = room.customerPositions?.[0];
  if (!hatch || !v._approach(hatch)) return null;
  G.visitors.push(v);
  return v;
}
