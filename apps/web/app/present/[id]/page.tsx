import IdentityClient from "../../account/identity-client";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <IdentityClient mode="presentation" presentationProject={id} />;
}
