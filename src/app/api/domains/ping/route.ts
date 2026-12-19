/** Lets the domain check confirm that a domain reaches this app (DNS, hosting and HTTPS all working). */
export function GET() {
  return Response.json({ app: "placioo" }, { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
}
