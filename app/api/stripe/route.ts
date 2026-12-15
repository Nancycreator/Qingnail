import { stripeEvent } from "../pay";
export const POST = (req: Request) => stripeEvent(req);
