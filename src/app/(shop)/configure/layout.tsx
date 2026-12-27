import { ConfiguratorProviders } from "@/features/configurator/providers";

export default function ConfigureLayout({ children }: LayoutProps<"/configure">) {
  return <ConfiguratorProviders>{children}</ConfiguratorProviders>;
}
