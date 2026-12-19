// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Food customers (takeaway at the hatch)
// ═══════════════════════════════════════════════════════════════
// A customer of a food business walks to the hatch (or waits beside it
// while it is busy), orders from the cook, steps aside while the food is
// made, then collects, pays and leaves. They leave without buying when
// nothing they want can be made, when the business closes, or when the
// wait runs out; food already cooking for them is wasted.
//
// States: arriving → [queuing] → at_hatch → ordering → waiting_food
//         → [to_collect] → collecting → leaving → fading_out → gone

import { G } from './game.js';
import { TOWNSHIP_WORLD } from './world-config.js';
import { Visitor } from './visitor.js';
import { characterLibrary } from './character-anim.js';
import { pickCustomerProfile, rollBudgetCents } from './customer.js';
import { chooseFoodOrder, reservedUnits, menuItem } from './kitchen.js';
import { isOperational } from './empire.js';
import { formatMoney } from './format.js';
import { fromCents } from './inventory.js';
import {
  fill, pick, foodLedger, cooksOnShift, menuAvailability, ordersFor, takeOrder, collectOrder,
  cancelOrder, loseSale,
} from './food.js';

const QUEUE_CHECK_TICKS = 12;
const WAIT_STATES = new Set(['queuing', 'at_hatch', 'ordering', 'waiting_food', 'to_collect']);

function canWalk(id) {
  return !characterLibrary.ready || !!characterLibrary.info(id)?.states?.walk;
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
  constructor(businessId, def, room, profile) {
    super('diner', room.typeKey);
    const c = def.customers;
    this.businessId = businessId;
    this.def = def;
    this.targetRoom = room;
    this.streetEntries = TOWNSHIP_WORLD.plan.premisesLayouts?.[room.layoutKey]?.customerEntries;
    this.shopper = true;
    this.characterId = profile.characterId;
    this.likes = profile.likes || {};
    this.itemCount = randInt(...(profile.items || [1, 1]));
    this.budgetCents = rollBudgetCents(profile);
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
    const list = kind === 'hatch' ? this.targetRoom.customerPositions : this.targetRoom.waitPositions;
    return (list || []).find(p => !this._spotTaken(p)) || null;
  }

  _at(pos) {
    return !!pos && Math.round(this.x) === pos.x && Math.round(this.y) === pos.y;
  }

  // Reserves a spot and walks there; false when it cannot be reached.
  _goTo(pos, kind) {
    this.spot = pos;
    this.spotKind = kind;
    const hatch = this.targetRoom.customerPositions[0];
    this.faceTile = kind === 'hatch' ? { x: pos.x, y: pos.y - 1 } : hatch ? { x: hatch.x, y: hatch.y - 1 } : null;
    return this._at(pos) || this.moveTo(pos.x, pos.y);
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

  // At the hatch with a cook there: decide, order, and hear the price.
  _placeOrder(cook) {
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
      if (choice.reason === 'out_of_stock') cook.say(pick(def.strings.cookSoldOut), 100);
      this._giveUp(choice.reason, fill(pick(def.strings.customerNothing), { items: named }));
      return;
    }
    this.order = takeOrder(this.businessId, this.id, choice.items);
    this.say(fill(pick(def.strings.customerOrder), { items: describe(def, choice.items) }), 90);
    this.replied = false;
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
        if (this.spotKind === 'hatch' && this._at(this.spot)) this._setState('at_hatch');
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
        if (hatch && this._goTo(hatch, 'hatch')) this._setState('arriving');
        break;
      }
      case 'at_hatch': {
        if (this._wait(dt)) break;
        const cook = cooksOnShift(this.businessId, this.targetRoom)[0];
        if (cook) this._placeOrder(cook);
        break;
      }
      case 'ordering': {
        const [orderPause, replyPause] = def.customers.orderPauses;
        if (this._wait(dt)) break;
        if (!this.replied && this.stateTimer >= orderPause) {
          this.replied = true;
          const cook = cooksOnShift(this.businessId, this.targetRoom)[0];
          const total = formatMoney(fromCents(this.order.totalCents), { cents: true });
          if (cook) cook.say(fill(pick(def.strings.cookReply), { total }), 90);
        }
        if (this.stateTimer >= orderPause + replyPause) {
          // Step aside so the next customer can order.
          const aside = this._freeSpot('wait');
          if (aside) this._goTo(aside, 'wait');
          this._setState('waiting_food');
        }
        break;
      }
      case 'waiting_food': {
        if (this._wait(dt)) break;
        const o = this.order;
        if (o.state === 'failed') {
          const cook = cooksOnShift(this.businessId, this.targetRoom)[0];
          if (cook) cook.say(pick(def.strings.cookSoldOut), 100);
          this._giveUp('out_of_stock', null);
          break;
        }
        if (o.state !== 'ready' || walking) break;
        if (this.spotKind === 'hatch' && this._at(this.spot)) { this._setState('collecting'); break; }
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
        if (this.stateTimer < def.customers.collectPause) break;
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
    this.state = 'leaving';
    this.stateTimer = 0;
    this.spot = null;
    this.spotKind = null;
    this.faceTile = null;
    this.converted = !!happy;
    this._walkToStreetExit(this.streetEntries);
  }
}

// A roster character not already on the map walks in from the street.
export function spawnFoodCustomer(businessId, def, room) {
  const c = def.customers;
  const active = new Map();
  for (const o of G.visitors) {
    if (o.state !== 'gone' && o.characterId) active.set(o.characterId, (active.get(o.characterId) || 0) + 1);
  }
  const profile = pickCustomerProfile(c.roster, active, Math.random, canWalk, c.maxSameCharacter || 1);
  if (!profile) return null;
  const v = new FoodCustomer(businessId, def, room, profile);
  if (!v.spawnAtStreet(v.streetEntries)) return null;
  const hatch = v._freeSpot('hatch');
  const target = hatch ? ['hatch', hatch] : ['wait', v._freeSpot('wait')];
  if (!target[1] || !v._goTo(target[1], target[0])) return null;
  G.visitors.push(v);
  return v;
}
