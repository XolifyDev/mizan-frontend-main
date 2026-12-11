const apkUrl =
  "https://github.com/XolifyDev/mizantv-downloads/releases/latest/download/MizanTV.apk";

export function GET() {
  return new Response(null, {
    status: 307,
    headers: { Location: apkUrl, "Cache-Control": "no-store" },
  });
}
