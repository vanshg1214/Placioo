import { BrandShell } from "@/components/brands/brand-shell";

export default async function BrandLayout({ children, params }: LayoutProps<"/brands/[brandId]">) {
  const { brandId } = await params;
  return <BrandShell brandId={brandId}>{children}</BrandShell>;
}
