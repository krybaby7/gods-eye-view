/**
 * One Claude run at a time on the owner's subscription. A Search or a
 * Refresh claims the slot and keeps it until it is done. A holder that gives
 * way (the country grid's model reader) has it only while nobody else wants
 * it.
 */
export function createClaudeSlot() {
  let owner = null;
  /** A holder that gives way to any claim: `{purpose, giveWay}`, or null. */
  let lender = null;

  return {
    /** Who holds the slot and keeps it: a Search or a Refresh. */
    owner: () => owner,
    /** Who holds the slot only until someone claims it, or null. */
    yielding: () => lender?.purpose ?? null,
    claim(purpose) {
      if (owner !== null) return null;
      if (lender) {
        // The claim is not made to wait: the slot passes over now and the
        // holder is told who took it, so it can stop its Claude run at once.
        const { giveWay } = lender;
        lender = null;
        try {
          giveWay(purpose);
        } catch {
          /* a holder that fails to stop must not refuse the claim */
        }
      }
      owner = purpose;
      return () => {
        owner = null;
      };
    },
    /**
     * Take the slot only while it is free, and give it up the moment a
     * Search or a Refresh claims it. To them the slot still reads as free:
     * `owner()` stays null. `giveWay(purpose)` is called once, when the slot
     * is taken away, with the purpose of the claim that took it.
     * @param {string} purpose
     * @param {(takenBy: string) => void} giveWay
     * @returns {?(() => void)} Release, or null when the slot is not free.
     */
    claimYielding(purpose, giveWay) {
      if (owner !== null || lender !== null) return null;
      const mine = { purpose, giveWay };
      lender = mine;
      return () => {
        if (lender === mine) lender = null;
      };
    },
  };
}

/** Reserve the subscription across both steps of a Search or Refresh. */
export const claudeSlot = createClaudeSlot();
