"use server";

import { cookies } from "next/headers";

import { REGION_COOKIE, REGION_COOKIE_MAX_AGE } from "@/config/regions";
import { regionSchema } from "@/contracts/region";

export async function setRegion(formData: FormData): Promise<void> {
  const region = regionSchema.parse(formData.get("region"));
  (await cookies()).set(REGION_COOKIE, region, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: REGION_COOKIE_MAX_AGE,
  });
}
