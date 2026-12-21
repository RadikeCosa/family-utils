import { timerNodeRequest } from "@/lib/training/timer-storage-server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = (request: Request) => timerNodeRequest(request, "checkpoint");
export const POST = (request: Request) => timerNodeRequest(request, "checkpoint");
