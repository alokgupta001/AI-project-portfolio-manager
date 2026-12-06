import IdentityClient from "../account/identity-client";

export const dynamic = "force-dynamic";

export default function Login() {
  return (
    <IdentityClient mode="login" capstone={process.env.PPM_CAPSTONE === "1"} />
  );
}
