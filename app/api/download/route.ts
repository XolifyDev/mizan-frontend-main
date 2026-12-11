const apkUrl =
  "https://expo.dev/artifacts/eas/sGGtSlhV7eovqforCe8ebz3YjKHV7lE_Qq5f_aw_p-Q.apk";

export function GET() {
  return Response.redirect(apkUrl, 307);
}
