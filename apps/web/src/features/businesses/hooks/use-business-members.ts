import { useQuery } from "@tanstack/react-query";
import type { BusinessMembershipRole } from "@ujumu/shared";
import { apiRequest } from "@/lib/api-client";

export interface BusinessMember { userId: string; email: string; fullName: string; role: BusinessMembershipRole; }
export interface WorkspaceMember { userId: string; email: string; fullName: string; role: "OWNER" | "ADMIN" | "MEMBER"; }

export function useBusinessMembers(businessId: string, enabled = true) {
  return useQuery({
    queryKey: ["business-members", businessId],
    queryFn: () => apiRequest<{ members: BusinessMember[] }>(`/businesses/${businessId}/members`).then((r) => r.members),
    enabled: Boolean(businessId) && enabled, retry: false,
  });
}

export function useWorkspaceMembers(businessId: string, enabled = true) {
  return useQuery({
    queryKey: ["business-eligible-members", businessId],
    queryFn: () => apiRequest<{ members: WorkspaceMember[] }>(`/businesses/${businessId}/eligible-members`).then((r) => r.members),
    enabled: Boolean(businessId) && enabled, retry: false,
  });
}
