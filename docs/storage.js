import { supabaseUrl, supabasePublishableKey } from "./config.js";

const budgets = "spending_tower_budgets";
const expenses = "spending_tower_expenses";
const authStorageKey = "spending-tower.auth";

function read(result) {
  if (result.error) throw result.error;
  return result.data;
}

export async function openStorage() {
  if (!supabaseUrl || !supabasePublishableKey.startsWith("sb_publishable_")) {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  }
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm");
  const client = createClient(supabaseUrl, supabasePublishableKey, {
    auth: { storageKey: authStorageKey, detectSessionInUrl: false },
  });

  async function getSession() {
    return read(await client.auth.getSession()).session;
  }

  async function getOrCreateSession() {
    const restoreOrCreate = async () => {
      const saved = await getSession();
      if (saved) return saved;
      const probe = authStorageKey + ".probe";
      try {
        localStorage.setItem(probe, "1");
        localStorage.removeItem(probe);
      } catch {
        throw new Error("SESSION_STORAGE_UNAVAILABLE");
      }
      const { session } = read(await client.auth.signInAnonymously());
      if (!session) throw new Error("SESSION_UNAVAILABLE");
      return session;
    };
    if (navigator.locks) {
      return navigator.locks.request(authStorageKey + ".create", restoreOrCreate);
    }
    return restoreOrCreate();
  }

  async function loadMonth(month) {
    const session = await getSession();
    if (!session) return { budget: null, entries: [] };
    const owner = session.user.id;

    async function loadExpenses() {
      const entries = [];
      let lastRecord = "0";
      while (true) {
        const rows = read(await client.from(expenses).select("id,amount::text,record_no::text")
          .eq("owner_id", owner).eq("month_start", month)
          .gt("record_no", lastRecord).order("record_no").limit(400));
        if (!rows.length) return entries;
        for (const row of rows) entries.push({ id: row.id, amount: BigInt(row.amount) });
        lastRecord = rows.at(-1).record_no;
      }
    }

    const [budget, entries] = await Promise.all([
      client.from(budgets).select("amount::text").eq("owner_id", owner)
        .eq("month_start", month).maybeSingle().then(read),
      loadExpenses(),
    ]);
    return { budget: budget ? BigInt(budget.amount) : null, entries };
  }

  async function saveBudget(month, amount) {
    const session = await getOrCreateSession();
    read(await client.from(budgets).upsert({
      owner_id: session.user.id, month_start: month, amount: amount.toString(),
    }, { onConflict: "owner_id,month_start" }));
  }

  async function addExpense(month, entry) {
    const session = await getSession();
    if (!session) throw new Error("SESSION_UNAVAILABLE");
    read(await client.from(expenses).upsert({
      id: entry.id, owner_id: session.user.id, month_start: month, amount: entry.amount.toString(),
    }, { onConflict: "id", ignoreDuplicates: true }));
  }

  async function deleteExpense(month, id) {
    const session = await getSession();
    if (!session) throw new Error("SESSION_UNAVAILABLE");
    read(await client.from(expenses).delete()
      .eq("owner_id", session.user.id).eq("month_start", month).eq("id", id));
  }

  return { loadMonth, saveBudget, addExpense, deleteExpense };
}
