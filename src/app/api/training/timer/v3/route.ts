import { routineLibraryRequest } from "@/lib/training/routine-library-server";
export const runtime = "nodejs";
export const GET = (request: Request) => routineLibraryRequest(request, true);
export const POST = GET;
