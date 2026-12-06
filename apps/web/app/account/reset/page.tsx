import IdentityClient from "../identity-client";

export const dynamic = "force-dynamic";

export default function Reset() {
  return (
    <IdentityClient mode="reset" capstone={process.env.PPM_CAPSTONE === "1"} />
  );
}
