// ═══════════════════════════════════════════════════════════════
//  BUSINESS TYCOON — Visitor NPC (clients, candidates, walk-ins)
// ═══════════════════════════════════════════════════════════════

import { findPath } from './pathfinding.js';
import {
  customerDialogue, checkoutCustomer, customerLeaveSpeech, roomVisitorCapacity, counterSpots,
  customerDisplayType, customerBrowseTicks, customerShelfDecision, pickCustomerEntry, getBusinessDef, shopServiceSlow,
} from './business.js';
import { getWalkable, getRoomInstances, findRoomByType, findAllRoomsByType } from './map.js';
import {
  MAP_W, MAP_H,
  VISITOR_ARRIVAL_SPEECH, VISITOR_QUEUE_SPEECH, VISITOR_DIALOGUES,
} from './config.js';

let nextVisitorId = 0;

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

const SKIN_TONES = ['#f5d0a9','#e8c090','#d4a878','#c09060','#a87848'];
const HAIR_COLORS = ['#2a1a0a','#4a2a10','#7a5a30','#1a1020','#a07040'];

// ─── Chair Claiming ─────────────────────────────────────
const _claimedChairs = new Set();

export function findAvailableChair(room) {
  if (!room || !room.furnitureList) return null;
  const chairs = room.furnitureList.filter(f => f.type === 'chair' && !_claimedChairs.has(f));
  if (chairs.length === 0) return null;
  return chairs[Math.floor(Math.random() * chairs.length)];
}

function claimChair(chair) {
  if (chair) _claimedChairs.add(chair);
}

function releaseChair(chair) {
  if (chair) _claimedChairs.delete(chair);
}

// ─── Room Occupancy Check ───────────────────────────────
const _occupiedStates = new Set([
  'entering_room', 'seated_waiting', 'agent_arriving', 'in_conversation',
]);

// "Occupied" = no room for another visitor. Most rooms take one at a time;
// a business counter can take one per customer spot.
export function isRoomOccupiedByVisitor(room, visitors) {
  const capacity = roomVisitorCapacity(room);
  if (capacity > 1) {
    // A shop is full when enough customers are inside (browsing or at the counter).
    let inside = 0;
    for (const v of visitors) {
      if (v.targetRoom === room && v.insideShop && v.state !== 'gone' && ++inside >= capacity) return true;
    }
    return false;
  }
  let n = 0;
  for (const v of visitors) {
    if (v.targetRoom === room && _occupiedStates.has(v.state) && ++n >= capacity) return true;
  }
  return false;
}

// field: 'spot' (counter), 'browseSpot' (shelf) or 'queueSpot' (outside the door).
function spotTaken(pos, self, field = 'spot') {
  return (Visitor._allVisitors || []).some(v => {
    const s = v[field];
    return v !== self && v.state !== 'gone' && s && s.x === pos.x && s.y === pos.y;
  });
}

// ─── Shopper routes ─────────────────────────────────────
// Street routes are long and repeat (entry point → shop door → exit), so
// they are cached. A cached path is reused only while every tile on it is
// still walkable; building over it just means a fresh search.
const PATH_CACHE_MAX = 64;
const _pathCache = new Map();

function cachedPath(walkable, sx, sy, tx, ty) {
  const key = (sx << 24) | (sy << 16) | (tx << 8) | ty;
  const hit = _pathCache.get(key);
  if (hit && hit.every(p => walkable[p.y]?.[p.x])) return hit;
  const path = findPath(walkable, sx, sy, tx, ty);
  if (path && path.length > 1) {
    if (_pathCache.size >= PATH_CACHE_MAX) _pathCache.delete(_pathCache.keys().next().value);
    _pathCache.set(key, path);
  }
  return path;
}

// Tiles just outside a door, nearest first, where customers wait when the shop is full.
function queueSpotsFor(room, walkable) {
  const door = room.doors?.[0];
  if (!door) return [];
  const out = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] }[door.edge] || [0, 1];
  const along = out[0] === 0 ? [1, 0] : [0, 1];
  const spots = [];
  for (let row = 1; row <= 2; row++) {
    for (const k of [0, -1, 1, -2, 2]) {
      const x = door.x + out[0] * row + along[0] * k;
      const y = door.y + out[1] * row + along[1] * k;
      const inRoom = x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
      if (!inRoom && walkable[y]?.[x]) spots.push({ x, y });
    }
  }
  return spots;
}

export class Visitor {
  constructor(type, targetRoomType) {
    this.id = nextVisitorId++;
    this.type = type; // 'client' | 'candidate' | 'walkin' | 'customer'
    this.targetRoomType = targetRoomType; // e.g. 'sales', 'hr', null for walk-in

    // Position & movement
    this.x = 0;
    this.y = 0;
    this.path = [];
    this.pathIdx = 0;
    this.speed = 0.022;
    this.dir = 2;
    this.frame = Math.random() * 100;
    this.bobY = 0;

    // State machine
    // entering → walking_to_door → [queuing_outside] → entering_room → seated_waiting
    // → agent_arriving → in_conversation → wrapping_up → leaving → gone
    this.state = 'entering';
    this.stateTimer = 0;

    // Gameplay
    this.patience = 1.0;
    this.satisfaction = 0.5;
    this.assignedAgent = null;
    this.targetRoom = null;
    this.serviceTimer = 0;

    // Chair system
    this.claimedChair = null;
    this.seated = false;

    // Agent dispatch
    this.needsAgent = false;
    this.requestedRole = null; // 'sales' | 'hr' | 'shopfront' | null

    // Dialogue system
    this.conversationStep = 0;
    this.conversationTimer = 0;
    this._dialogueSeq = null;
    this._linePause = 0;

    // Visual
    this.skinTone = pick(SKIN_TONES);
    this.hairColor = pick(HAIR_COLORS);
    this.hairStyle = Math.floor(Math.random() * 3);
    this.speech = null;
    this.speechTimer = 0;

    // Walk-in browsing
    this.browseRoomsVisited = 0;
    this.browseTarget = null;

    // Business customers (shoppers): street entry, shelf browsing, counter, street exit.
    this.shopper = false;
    this.characterId = null;
    this.insideShop = false;
    this.spot = null;        // counter spot
    this.browseSpot = null;  // shelf spot
    this.queueSpot = null;   // outside the door
    this.faceTile = null;    // tile looked at while standing (shelf or till)
    this.alpha = 1;
    this.browseTime = 0;
  }

  say(text, duration = 100) {
    this.speech = text;
    this.speechTimer = duration;
  }

  moveTo(tx, ty) {
    const walkable = getWalkable();
    const sx = Math.round(this.x), sy = Math.round(this.y);
    const path = this.shopper ? cachedPath(walkable, sx, sy, tx, ty) : findPath(walkable, sx, sy, tx, ty);
    if (path && path.length > 1) {
      this.path = path;
      // Shoppers first step to the centre of their own tile, so a route never
      // starts with a diagonal shortcut past a shelf or wall corner.
      this.pathIdx = this.shopper ? 0 : 1;
      return true;
    }
    return false;
  }

  // Business customers arrive on foot from a street entry point.
  spawnAtStreet(entries) {
    const entry = pickCustomerEntry(entries);
    if (!entry || !getWalkable()[entry.y]?.[entry.x]) return this.spawnAtLobbyEntrance();
    this.x = entry.x;
    this.y = entry.y;
    return true;
  }

  _walkToStreetExit(entries) {
    const exit = pickCustomerEntry(entries);
    if (exit && this.moveTo(exit.x, exit.y)) return;
    this.moveToLobbyEntrance();
  }

  _queueOutside(room) {
    const walkable = getWalkable();
    this.queueSpot = null;
    for (const pos of queueSpotsFor(room, walkable)) {
      if (spotTaken(pos, this, 'queueSpot')) continue;
      this.queueSpot = pos;
      this.moveTo(pos.x, pos.y);
      this.faceTile = { x: room.doors[0].x, y: room.doors[0].y };
      break;
    }
  }

  // Inside the shop: go and look at the display holding what they came for.
  _enterShop() {
    const room = this.targetRoom;
    this.insideShop = true;
    this.queueSpot = null;
    const displayType = customerDisplayType(this);
    const display = room.furnitureList.find(f => f.type === displayType) || null;
    let best = null, bestD = Infinity;
    for (const pos of room.browsePositions || []) {
      if (spotTaken(pos, this, 'browseSpot')) continue;
      const d = display ? Math.max(Math.abs(pos.x - display.x), Math.abs(pos.y - display.y)) : 0;
      if (d < bestD) { bestD = d; best = pos; }
    }
    if (!best) { this._goToCounter(); return; }
    this.browseSpot = best;
    this.faceTile = display ? { x: display.x, y: display.y } : null;
    this.moveTo(best.x, best.y);
    this.state = 'browsing_shelf';
    this.stateTimer = 0;
    this.browseTime = customerBrowseTicks();
  }

  // Take a free counter spot, or keep waiting by the shelf.
  _goToCounter() {
    const room = this.targetRoom;
    const walkable = getWalkable();
    for (const pos of counterSpots(room)) {
      if (spotTaken(pos, this) || !walkable[pos.y]?.[pos.x]) continue;
      this.spot = pos;
      this.browseSpot = null;
      this.moveTo(pos.x, pos.y);
      const till = room.furnitureList.find(f => f.role === 'payment_point');
      this.faceTile = till ? { x: till.x, y: till.y } : null;
      this.state = 'entering_room';
      return true;
    }
    this.state = 'waiting_for_counter';
    this.stateTimer = 0;
    return false;
  }

  _moveToRoomDoor(room) {
    if (!room) return false;
    if (room.doors && room.doors.length > 0) {
      const door = room.doors[0];
      if (this.moveTo(door.x, door.y)) {
        this.targetRoom = room;
        return true;
      }
    }
    // Fallback: room edge
    const walkable = getWalkable();
    const cx = room.x + Math.floor(room.w / 2);
    const cy = room.y + Math.floor(room.h / 2);
    for (let r = 0; r <= 3; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const tx = cx + dx, ty = cy + dy;
          if (tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && walkable[ty]?.[tx]) {
            if (this.moveTo(tx, ty)) {
              this.targetRoom = room;
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  moveToRoom(roomTypeKey) {
    const room = findRoomByType(roomTypeKey);
    if (!room) return false;
    return this._moveToRoomDoor(room);
  }

  moveToLobbyEntrance() {
    const lobby = findRoomByType('lobby');
    if (!lobby) return false;
    if (lobby.doors && lobby.doors.length > 0) {
      const door = lobby.doors[0];
      return this.moveTo(door.x, door.y);
    }
    return this.moveTo(lobby.x + Math.floor(lobby.w / 2), lobby.y + Math.floor(lobby.h / 2));
  }

  spawnAtLobbyEntrance() {
    const lobby = findRoomByType('lobby');
    if (!lobby) return false;
    if (lobby.doors && lobby.doors.length > 0) {
      const door = lobby.doors[0];
      this.x = door.x;
      this.y = door.y;
    } else {
      this.x = lobby.x;
      this.y = lobby.y;
    }
    return true;
  }

  _enterRoom() {
    if (!this.targetRoom) { this.leave(false); return; }
    if (this.shopper) { this._enterShop(); return; }

    // Try to claim a chair
    const chair = findAvailableChair(this.targetRoom);
    if (chair) {
      this.claimedChair = chair;
      claimChair(chair);
      this.moveTo(chair.x, chair.y);
    } else {
      // No chair — use a customer spot, then a workPosition, then room center
      const room = this.targetRoom;
      const walkable = getWalkable();
      let found = false;
      // Staff spots are only a fallback for rooms without customer spots.
      const spots = room.customerPositions?.length ? room.customerPositions : room.workPositions;
      for (const pos of spots) {
        if (spotTaken(pos, this)) continue;
        if (walkable[pos.y]?.[pos.x] && this.moveTo(pos.x, pos.y)) { this.spot = pos; found = true; break; }
      }
      if (!found) {
        const cx = room.x + Math.floor(room.w / 2);
        const cy = room.y + Math.floor(room.h / 2);
        for (let r = 0; r <= 2; r++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              const tx = cx + dx, ty = cy + dy;
              if (tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && walkable[ty]?.[tx]) {
                if (this.moveTo(tx, ty)) { found = true; break; }
              }
              if (found) break;
            }
            if (found) break;
          }
        }
      }
    }
    this.state = 'entering_room';
  }

  startConversation(agent) {
    this.assignedAgent = agent;
    this.state = 'in_conversation';
    this.conversationStep = 0;
    this.conversationTimer = 0;
    this.needsAgent = false;
    this.satisfaction += 0.15;
    if (this.patience > 0.7) this.satisfaction += 0.2;

    // Pick a dialogue sequence
    const shopSeq = this.type === 'customer' ? customerDialogue(this) : null;
    const seqs = VISITOR_DIALOGUES[this.type];
    this._dialogueSeq = shopSeq || (seqs ? pick(seqs) : null);
    this._linePause = 0;
  }

  leave(happy) {
    this.state = 'leaving';
    this.spot = null;
    this.browseSpot = null;
    this.queueSpot = null;
    this.faceTile = null;
    this.insideShop = false;
    this.converted = happy && (this.type === 'customer' || this.type === 'client');
    // Release chair
    if (this.claimedChair) {
      releaseChair(this.claimedChair);
      this.claimedChair = null;
    }
    this.seated = false;
    this.needsAgent = false;
    // Clear agent reference
    if (this.assignedAgent && this.assignedAgent._servingVisitor === this) {
      this.assignedAgent._servingVisitor = null;
    }
    this.assignedAgent = null;
    const shopSpeech = this.type === 'customer' ? customerLeaveSpeech(this, happy) : null;
    if (shopSpeech) {
      this.say(shopSpeech, 120);
    } else if (this.shopper) {
      // Keeps what they said at the shelf or counter on screen.
    } else if (happy) {
      const happySpeech = this.type === 'customer'
        ? pick(['Great find! 🛍️', 'Love it! 👗', 'I\'ll be back!', 'Amazing style! ⭐'])
        : pick(['Thanks! 😊', 'Great! 👍', 'Nice office!', 'Impressed! ⭐']);
      this.say(happySpeech, 120);
    } else {
      this.say(pick(['Too slow! 😤', 'Leaving... 😒', 'Not worth it.', 'Bye. 👎']), 120);
    }
    if (this.shopper) this._walkToStreetExit();
    else this.moveToLobbyEntrance();
  }

  update(dt, visitors) {
    Visitor._allVisitors = visitors || [];
    this.frame += dt;

    // Speech countdown
    if (this.speechTimer > 0) {
      this.speechTimer -= dt;
      if (this.speechTimer <= 0) this.speech = null;
    }

    // Bob animation for walking states
    const isMoving = this.state === 'entering' || this.state === 'walking_to_door'
      || this.state === 'entering_room' || this.state === 'leaving' || this.state === 'browsing';
    if (isMoving) {
      this.bobY = Math.sin(this.frame * 0.15) * 1.5;
    } else {
      this.bobY *= 0.9;
    }

    if (this.shopper) {
      const fade = getBusinessDef()?.customers.fadeTicks || 1;
      if (this.state === 'fading_out') this.alpha = Math.max(0, this.alpha - dt / fade);
      else if (this.alpha < 1) this.alpha = Math.min(1, this.alpha + dt / fade);
    }

    switch (this.state) {
      case 'entering':
        this._tickMovement(dt);
        if (this.path.length === 0 || this.pathIdx >= this.path.length) {
          if (!this.shopper) this.say(pick(VISITOR_ARRIVAL_SPEECH[this.type] || VISITOR_ARRIVAL_SPEECH.walkin), 80);
          if (this.type === 'walkin' && !this.targetRoomType) {
            this.state = 'browsing';
            this.stateTimer = 0;
            this._browseNextRoom();
          } else {
            this.state = 'walking_to_door';
            this._navigateToTarget();
          }
        }
        break;

      case 'walking_to_door':
        this._tickMovement(dt);
        if (this.path.length === 0 || this.pathIdx >= this.path.length) {
          if (!this.targetRoom) {
            // No target room — wait in lobby
            this.state = 'seated_waiting';
            this.needsAgent = true;
            this.requestedRole = this.type === 'client' ? 'sales' : this.type === 'candidate' ? 'hr' : this.type === 'customer' ? 'shopfront' : null;
            break;
          }
          // Check if room is occupied — try alternate rooms first
          if (isRoomOccupiedByVisitor(this.targetRoom, visitors || [])) {
            const altRooms = this.targetRoomType
              ? findAllRoomsByType(this.targetRoomType).filter(r => r !== this.targetRoom && !isRoomOccupiedByVisitor(r, visitors || []))
              : [];
            if (altRooms.length > 0) {
              this._moveToRoomDoor(altRooms[0]);
              break; // Re-walk to alternate room
            }
            this.state = 'queuing_outside';
            this.stateTimer = 0;
            if (this.shopper) {
              this._queueOutside(this.targetRoom);
              this.say(pick(getBusinessDef().strings.customerQueue), 80);
            } else {
              this.say(pick(VISITOR_QUEUE_SPEECH[this.type] || VISITOR_QUEUE_SPEECH.walkin), 80);
            }
          } else {
            this._enterRoom();
          }
        }
        break;

      case 'queuing_outside':
        if (this.shopper) this._tickMovement(dt);
        this.stateTimer += dt;
        // Patience drains at half rate while queuing
        if (this.patience <= 0) {
          this.satisfaction -= 0.15;
          this.leave(false);
          break;
        }
        // Re-check every ~30 ticks (a spaza customer as often as the counter retry)
        if (this.stateTimer >= (this.shopper ? getBusinessDef()?.customers.counterRetryTicks || 15 : 30)) {
          this.stateTimer = 0;
          if (!this.targetRoom || !isRoomOccupiedByVisitor(this.targetRoom, visitors || [])) {
            this._enterRoom();
          } else if (this.targetRoomType) {
            // Try an alternate room of the same type
            const altRooms = findAllRoomsByType(this.targetRoomType)
              .filter(r => r !== this.targetRoom && !isRoomOccupiedByVisitor(r, visitors || []));
            if (altRooms.length > 0) {
              this._moveToRoomDoor(altRooms[0]);
              this.state = 'walking_to_door';
            }
          }
        }
        break;

      case 'entering_room':
        this._tickMovement(dt);
        if (this.path.length === 0 || this.pathIdx >= this.path.length) {
          // Arrived at chair/position
          if (this.claimedChair) {
            this.seated = true;
          }
          this.state = 'seated_waiting';
          this.stateTimer = 0;
          this.needsAgent = true;
          this.requestedRole = this.type === 'client' ? 'sales' : this.type === 'candidate' ? 'hr' : this.type === 'customer' ? 'shopfront' : null;
        }
        break;

      case 'seated_waiting':
        this.stateTimer += dt;
        if (this.patience <= 0) {
          this.satisfaction -= 0.15;
          this.leave(false);
        }
        break;

      case 'agent_arriving':
        this.stateTimer += dt;
        // Check if assigned agent arrived in room
        if (this.assignedAgent) {
          const a = this.assignedAgent;
          // Agent broke or got reassigned?
          if (!a._servingVisitor || a._servingVisitor !== this) {
            this.assignedAgent = null;
            this.state = 'seated_waiting';
            this.needsAgent = true;
            break;
          }
          // Agent arrived? Check if in same room or close enough
          if (this.targetRoom) {
            const r = this.targetRoom;
            const inRoom = a.x >= r.x && a.x < r.x + r.w && a.y >= r.y && a.y < r.y + r.h;
            if (inRoom && (a.state === 'idle' || a.state === 'working')) {
              this.startConversation(a);
            }
          } else {
            // No target room — just check proximity
            if (Math.abs(a.x - this.x) < 3 && Math.abs(a.y - this.y) < 3
              && (a.state === 'idle' || a.state === 'working')) {
              this.startConversation(a);
            }
          }
        }
        if (this.patience <= 0) {
          this.satisfaction -= 0.15;
          this.leave(false);
        }
        break;

      case 'in_conversation':
        this.conversationTimer += dt;
        this._tickDialogue(dt);
        break;

      case 'wrapping_up':
        this.stateTimer += dt;
        if (this.stateTimer >= (this.shopper ? (getBusinessDef()?.customers.wrapUpTicks ?? 30) * shopServiceSlow() : 30)) {
          this.leave(this.satisfaction > 0.5);
        }
        break;

      case 'browsing':
        // Walk-ins wander and look around
        this.stateTimer += dt;
        this._tickMovement(dt);
        if (this.path.length === 0 || this.pathIdx >= this.path.length) {
          this.browseRoomsVisited++;
          if (this.browseRoomsVisited >= 3 || this.stateTimer > 400) {
            this.leave(this.satisfaction > 0.4);
          } else {
            // Sit briefly in a chair if available
            const rooms = getRoomInstances().filter(r => r.constructionProgress >= 1);
            const room = rooms.length > 0 ? pick(rooms) : null;
            if (room) {
              const chair = findAvailableChair(room);
              if (chair && Math.random() < 0.4) {
                this.claimedChair = chair;
                claimChair(chair);
                this.targetRoom = room;
                this.moveTo(chair.x, chair.y);
                // Will release after arriving and sitting briefly
                this._browseSitTimer = 60 + Math.random() * 60;
              } else {
                this._browseNextRoom();
              }
            } else {
              this._browseNextRoom();
            }
          }
        }
        // Handle brief sitting during browsing
        if (this.claimedChair && this._browseSitTimer !== undefined) {
          if (this.path.length === 0 || this.pathIdx >= this.path.length) {
            this.seated = true;
            this._browseSitTimer -= dt;
            if (this._browseSitTimer <= 0) {
              this.seated = false;
              releaseChair(this.claimedChair);
              this.claimedChair = null;
              this.targetRoom = null;
              delete this._browseSitTimer;
              this._browseNextRoom();
            }
          }
        }
        break;

      case 'browsing_shelf':
        this._tickMovement(dt);
        if (this.pathIdx < this.path.length) break;
        this.stateTimer += dt;
        if (this.stateTimer >= this.browseTime) {
          const d = customerShelfDecision(this);
          if (d.buy) {
            this._goToCounter();
          } else {
            if (d.speech) this.say(d.speech, 130);
            this.leave(false);
          }
        }
        break;

      case 'waiting_for_counter':
        // Basket chosen, every counter spot taken: wait by the shelf.
        this.stateTimer += dt;
        if (this.patience <= 0) {
          this.leave(false);
        } else if (this.stateTimer >= (getBusinessDef()?.customers.counterRetryTicks || 15)) {
          this.stateTimer = 0;
          this._goToCounter();
        }
        break;

      case 'leaving':
        this._tickMovement(dt);
        if (this.path.length === 0 || this.pathIdx >= this.path.length) {
          this.state = this.shopper ? 'fading_out' : 'gone';
        }
        break;

      case 'fading_out':
        if (this.alpha <= 0) this.state = 'gone';
        break;

      case 'gone':
        break;
    }
  }

  _tickDialogue(dt) {
    if (!this._dialogueSeq || this.conversationStep >= this._dialogueSeq.length) {
      // Conversation done
      this.state = 'wrapping_up';
      this.stateTimer = 0;
      this.seated = false;
      if (this.type === 'customer' && this.basket) {
        checkoutCustomer(this);
        return;
      }
      this.say(pick(['Goodbye!', 'Thanks for your time!', 'See you soon!']), 60);
      return;
    }

    this._linePause -= dt;
    if (this._linePause > 0) return;

    const line = this._dialogueSeq[this.conversationStep];
    const [speaker, text, pause] = line;

    if (speaker === 'visitor') {
      this.say(text, pause + 10);
    } else if (speaker === 'agent' && this.assignedAgent) {
      this.assignedAgent.say(text, pause + 10);
    }

    this._linePause = pause;
    this.conversationStep++;
  }

  _navigateToTarget() {
    if (this.targetRoomType) {
      // Pick the least-occupied room of this type to distribute visitors
      const allRooms = findAllRoomsByType(this.targetRoomType);
      let room = null;
      if (allRooms.length > 1) {
        // Count visitors targeting each room, prefer unoccupied
        let best = null, bestCount = Infinity;
        for (const r of allRooms) {
          const count = (this.constructor._allVisitors || [])
            .filter(v => v !== this && v.targetRoom === r && v.state !== 'gone' && v.state !== 'leaving').length;
          if (count < bestCount) { bestCount = count; best = r; }
        }
        room = best;
      } else {
        room = allRooms[0] || null;
      }
      if (room) {
        this._moveToRoomDoor(room);
      } else {
        // Target room doesn't exist, request agent in lobby
        this.state = 'seated_waiting';
        this.needsAgent = true;
        this.requestedRole = this.type === 'client' ? 'sales' : this.type === 'candidate' ? 'hr' : this.type === 'customer' ? 'shopfront' : null;
      }
    }
  }

  _browseNextRoom() {
    const rooms = getRoomInstances().filter(r => r.constructionProgress >= 1);
    if (rooms.length === 0) return;
    // Prefer shopfront on first visit if available
    let room;
    if (this.browseRoomsVisited === 0) {
      const shopfront = rooms.find(r => r.type === 'shopfront');
      room = shopfront || pick(rooms);
    } else {
      room = pick(rooms);
    }
    const walkable = getWalkable();
    const cx = room.x + Math.floor(room.w / 2);
    const cy = room.y + Math.floor(room.h / 2);
    for (let r = 0; r <= 2; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const tx = cx + dx, ty = cy + dy;
          if (tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && walkable[ty]?.[tx]) {
            if (this.moveTo(tx, ty)) return;
          }
        }
      }
    }
  }

  _tickMovement(dt) {
    if (this.pathIdx >= this.path.length) return;

    const target = this.path[this.pathIdx];
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    const step = this.speed * dt;
    // Snap instead of overshooting: at 4x speed a step is over half a tile,
    // and an overshoot would swing the visitor past a wall or shelf corner.
    if (dist < 0.1 || step >= dist) {
      this.x = target.x;
      this.y = target.y;
      this.pathIdx++;
    } else {
      this.x += (dx / dist) * step;
      this.y += (dy / dist) * step;
    }

    // Update facing direction
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
      if (dx > 0 && dy > 0) this.dir = 1;      // SE
      else if (dx > 0 && dy <= 0) this.dir = 0; // NE
      else if (dx <= 0 && dy > 0) this.dir = 2; // SW
      else this.dir = 3;                          // NW
    }
  }
}
