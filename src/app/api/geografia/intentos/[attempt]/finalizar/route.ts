import { geographyRequest } from "@/lib/geography/server";
export const runtime = "nodejs";
export async function POST(request:Request,{params}:{params:Promise<{attempt:string}>}) {return geographyRequest(request,'finish',(await params).attempt);}
