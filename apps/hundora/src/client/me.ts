import type { Me } from "@/shared/api";
import { useQuery } from "./api";

export const useMe = () => useQuery<Me>("/me");
