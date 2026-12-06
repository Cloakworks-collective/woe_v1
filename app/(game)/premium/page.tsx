import { redirect } from "next/navigation";

// The Charter is bought on the account, outside the game (spec/premium.md).
export default function PremiumMoved() {
  redirect("/account/premium");
}
