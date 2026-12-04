import Link from "next/link";
import Image from "next/image";

import { SignupForm } from "@/components/signup-form";

export default function SignupPage() {
  return (
    <div className="bg-muted flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <Link href="/" className="flex items-center gap-2.5 self-center font-medium">
          <Image
            src="/logo.png"
            alt="Dormitory Evaluation System logo"
            width={28}
            height={28}
            className="size-7 rounded-md"
            priority
          />
          Dormitory Evaluation System
        </Link>
        <SignupForm />
      </div>
    </div>
  );
}
