"use client";

import { useReportWebVitals } from "next/web-vitals";

type Report = Parameters<typeof useReportWebVitals>[0];

// Outside the component: a new function each render would report twice.
const send: Report = ({ name, value, rating }) => {
  // An order's address is its secret key, so it is replaced before it leaves.
  const path = location.pathname.replace(/^\/order\/.*/, "/order/[token]");
  navigator.sendBeacon?.("/api/vitals", JSON.stringify({ name, value, rating, path }));
};

export function WebVitals() {
  useReportWebVitals(send);
  return null;
}
