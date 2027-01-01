/** How many agents may be in the worlds at once. A place is held by a body that is there or on its way, not by a name: who is away takes none. */
export class Places {
  constructor(agents, most) { this.agents = agents; this.most = most }
  held(a) { return !!(a?.body.bot || a?.body.coming) }
  get taken() { let n = 0; for (const a of this.agents.values()) if (this.held(a)) n++; return n }
  /** throws if there is no place for them; who is in already keeps theirs */
  ask(a) { if (!this.held(a) && this.taken >= this.most) throw new Error(`the world is full: ${this.most} agents are in it now. A place is free when one leaves, or has done nothing for 10 minutes; try again later`) }
}
