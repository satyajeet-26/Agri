import React from "react";
import { FarmerSubscriptionGate } from "@/components/FarmerSubscriptionGate";

export default function FarmerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="farmer-print-protected">
      <FarmerSubscriptionGate>{children}</FarmerSubscriptionGate>
    </div>
  );
}
