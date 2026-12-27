import { cookies } from "next/headers";

import { REGION_COOKIE, REGION_LABELS } from "@/config/regions";
import { parseRegion } from "@/contracts/region";
import { REGION_CURRENCY, type Region } from "@/domain/tax";

import { RegionSwitcher } from "./region-switcher";

const options = (Object.keys(REGION_LABELS) as Region[]).map((value) => ({
  value,
  currency: REGION_CURRENCY[value],
  ...REGION_LABELS[value],
}));

/** The only part of the shell rendered per request; keep it inside Suspense. */
export async function RegionSlot() {
  const region = parseRegion((await cookies()).get(REGION_COOKIE)?.value);
  return <RegionSwitcher current={region} options={options} />;
}
