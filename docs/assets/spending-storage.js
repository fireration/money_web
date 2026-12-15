import { supabaseUrl, supabasePublishableKey } from "./config.js";

const keyFormat = /^[0-9a-f]{64}$/;

export async function openStorage() {
  if (!supabaseUrl || !supabasePublishableKey.startsWith("sb_publishable_")) {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  }

  const project = new URL(supabaseUrl);
  const storageKey = "spending-tower.browser-key." + project.hostname;
  const endpoint = new URL("/rest/v1/rpc/spending_tower_access", project);

  function readKey() {
    let key;
    try {
      key = localStorage.getItem(storageKey);
    } catch {
      throw new Error("BROWSER_STORAGE_UNAVAILABLE");
    }
    if (key !== null && !keyFormat.test(key)) throw new Error("BROWSER_KEY_INVALID");
    return key;
  }

  async function getOrCreateKey() {
    const getKey = () => {
      const current = readKey();
      if (current) return current;
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      try {
        localStorage.setItem(storageKey, key);
        if (localStorage.getItem(storageKey) !== key) throw new Error();
      } catch {
        throw new Error("BROWSER_STORAGE_UNAVAILABLE");
      }
      return key;
    };
    if (navigator.locks) return navigator.locks.request(storageKey, getKey);
    return getKey();
  }

  async function request(action, month, key, values = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          apikey: supabasePublishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_action: action, p_month: month, p_browser_key: key, ...values }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("SUPABASE_REQUEST_FAILED");
      return action === "load" ? await response.json() : null;
    } catch (error) {
      if (controller.signal.aborted) throw new Error("STORAGE_TIMEOUT");
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function loadMonth(month) {
    const key = readKey();
    if (!key) return { budget: null, entries: [] };
    const data = await request("load", month, key);
    return {
      budget: data.budget === null ? null : BigInt(data.budget),
      entries: data.entries.map((entry) => ({ id: entry.id, amount: BigInt(entry.amount) })),
    };
  }

  async function saveBudget(month, amount) {
    const key = await getOrCreateKey();
    await request("budget", month, key, { p_amount: amount.toString() });
  }

  async function addExpense(month, entry) {
    const key = readKey();
    if (!key) throw new Error("BROWSER_KEY_MISSING");
    await request("add", month, key, { p_expense_id: entry.id, p_amount: entry.amount.toString() });
  }

  async function deleteExpense(month, id) {
    const key = readKey();
    if (!key) throw new Error("BROWSER_KEY_MISSING");
    await request("delete", month, key, { p_expense_id: id });
  }

  return { loadMonth, saveBudget, addExpense, deleteExpense };
}
