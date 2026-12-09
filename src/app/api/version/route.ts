import { NextResponse } from "next/server";
import { APP_VERSION, BUILD_ID, BUILD_TIME } from "@/lib/build-info";

export async function GET() {
  return NextResponse.json(
    {
      version: APP_VERSION,
      buildId: BUILD_ID,
      buildTime: BUILD_TIME,
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      },
    }
  );
}
