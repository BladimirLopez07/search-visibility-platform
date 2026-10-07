import { open, seal } from "../envelope";
import { createKeyWrapperFromEnv } from "../from-env";

const wrapper = createKeyWrapperFromEnv();
const sealed = await seal(wrapper, "kms-check", "kms-check");
const back = await open(wrapper, sealed, "kms-check");
if (back !== "kms-check") throw new Error("Round trip failed");
console.log(`Envelope round trip OK using ${wrapper.constructor.name}`);
