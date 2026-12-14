export async function GET() {
  try {
    const response = await fetch(
      "https://api.github.com/repos/XolifyDev/mizantv-downloads/releases/latest",
      { next: { revalidate: 300 }, signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) throw new Error("Release lookup failed");
    const release = await response.json();
    const version = Number(/^Android versionCode: (\d+)\s*$/m.exec(release.body ?? "")?.[1]);
    if (!Number.isSafeInteger(version) || version < 1 || release.draft !== false ||
      release.prerelease !== false || !Array.isArray(release.assets) ||
      !release.assets.some((asset: { name?: string; state?: string }) =>
        asset?.name === "MizanTV.apk" && asset.state === "uploaded")) {
      throw new Error("No published APK build number");
    }
    return Response.json({ buildNumber: version });
  } catch {
    return Response.json({ error: "Release information unavailable" }, { status: 503 });
  }
}
