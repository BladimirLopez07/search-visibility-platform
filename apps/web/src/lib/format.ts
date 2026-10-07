export const formatDate = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "medium" });
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
