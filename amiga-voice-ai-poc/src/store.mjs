import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

export class CallStore {
  constructor(path = "data/calls.jsonl") {
    this.path = path;
    this.records = new Map();
  }

  async create(record) {
    this.records.set(record.id, structuredClone(record));
    await this.persist(this.records.get(record.id));
    return this.get(record.id);
  }

  get(id) {
    const record = this.records.get(id);
    return record ? structuredClone(record) : null;
  }

  list() {
    return [...this.records.values()].map((record) => structuredClone(record));
  }

  async update(id, patch) {
    const current = this.records.get(id);
    if (!current) throw new Error("Unknown call");
    const next = { ...current, ...structuredClone(patch), updated_at: new Date().toISOString() };
    this.records.set(id, next);
    await this.persist(next);
    return this.get(id);
  }

  async persist(record) {
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, JSON.stringify(record) + "\n", { encoding: "utf8", mode: 0o600 });
  }
}
