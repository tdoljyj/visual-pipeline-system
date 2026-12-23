import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ConnectGuide } from "../../../../components/account/connect-guide.tsx";
import { Connections } from "../../../../components/account/connections.tsx";
import { getAuth, getBaseUrl, getUser } from "../../../../server/auth.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("settings.connections"))("title") };
}

export default async function ConnectionsPage() {
  const [t, user] = await Promise.all([getTranslations("settings.connections"), getUser()]);
  if (!user) redirect("/sign-in");
  const connections = await getAuth().listConnections(user.id);
  return (
    <>
      <h1 className="text-xl leading-tight">{t("title")}</h1>
      <ConnectGuide url={`${getBaseUrl()}/mcp`} />
      <Connections connections={connections} />
    </>
  );
}
