import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Later classes win over conflicting earlier ones (e.g. a ghost button's text color override). */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
