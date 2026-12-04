import { NextResponse } from "next/server";
import { adminOnly } from "@/lib/admin";
import { errorResponse } from "@/lib/api-helpers";
import { mealUsage, readUsage, summarizeUsage } from "@/lib/ai-usage";

/**
 * The AI cost report (admin only): average and worst-case cost of one meal, and per
 * step. `?meal=<id>` returns one meal's calls and total instead.
 */
export async function GET(req: Request) {
  const denied = await adminOnly(req);
  if (denied) return denied;
  try {
    const meal = new URL(req.url).searchParams.get("meal");
    const records = await readUsage(meal ?? undefined);
    return NextResponse.json(meal ? mealUsage(records, meal) : summarizeUsage(records));
  } catch (err) {
    return errorResponse(err);
  }
}
