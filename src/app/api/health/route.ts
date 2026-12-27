import { connection } from "next/server";

import { getDb } from "@/server/db/client";
import { pingDatabase } from "@/server/repositories/health";

import { crash, success } from "../_lib/respond";

export async function GET(): Promise<Response> {
  // The answer is about now, so it is never prerendered.
  await connection();
  try {
    await pingDatabase(await getDb());
    return success({ status: "ok" });
  } catch (error) {
    const response = await crash("health.database_unreachable", error, "The database does not answer.");
    return new Response(response.body, { status: 503, headers: response.headers });
  }
}
