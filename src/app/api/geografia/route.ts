import { geographyRequest } from "@/lib/geography/server";
export const runtime = "nodejs";
export async function GET(request:Request) { return geographyRequest(request,'progress'); }
