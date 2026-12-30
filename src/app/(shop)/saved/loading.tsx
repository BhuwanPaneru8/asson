import { ProductGridSkeleton } from "@/components/ui/skeletons";
import { Skeleton } from "@/components/ui/misc";

export default function Loading() {
  return <div className="container-page py-8 md:py-12" aria-busy="true"><Skeleton className="mb-8 h-10 w-40" /><ProductGridSkeleton count={4} /></div>;
}
