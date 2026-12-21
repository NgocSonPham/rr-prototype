// Typed access to the Revenues Rocket database.
// `database.ts` is generated from the live schema with:
//   supabase gen types typescript --local > packages/db/src/database.ts

export type { Database, Json } from "./database.js";

import type { Database as DB } from "./database.js";

type PublicSchema = DB["public"];

export type Tables = PublicSchema["Tables"];
export type Views = PublicSchema["Views"];
export type Functions = PublicSchema["Functions"];
export type Enums = PublicSchema["Enums"];
export type CompositeTypes = PublicSchema["CompositeTypes"];

export type TableName = keyof Tables & string;

export type Row<T extends TableName> = Tables[T]["Row"];
export type Insert<T extends TableName> = Tables[T]["Insert"];
export type Update<T extends TableName> = Tables[T]["Update"];
