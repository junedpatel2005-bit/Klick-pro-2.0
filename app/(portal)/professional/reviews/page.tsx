import type { Metadata } from "next";
import ProfessionalReviews from "@/routes/professional/reviews";

export const metadata: Metadata = {
  title: "Reviews",
};

export default function ProfessionalReviewsPage() {
  return <ProfessionalReviews />;
}
