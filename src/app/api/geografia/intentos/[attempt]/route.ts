import { geographyRequest } from "@/lib/geography/server";
export const runtime = "nodejs";
export async function GET(request:Request,{params}:{params:Promise<{attempt:string}>}) {return geographyRequest(request,'read',(await params).attempt);}
