"use client";

import { LicenseInfo } from "@mui/x-license";

// MUI X Premium components, such as the data grid, show a watermark without the license key.
// Next.js inlines NEXT_PUBLIC_ values when it builds, so changing the key needs a new build.
if (process.env.NEXT_PUBLIC_MUI_X_LICENSE_KEY) {
  LicenseInfo.setLicenseKey(process.env.NEXT_PUBLIC_MUI_X_LICENSE_KEY);
}

/** Sets the MUI X license key in the browser before any Premium component renders. */
export function MuiXLicense() {
  return null;
}
