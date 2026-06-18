"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Headphones, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { api, setToken } from "@/lib/api";
import { Button, Card, Input } from "@/components/ui";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

type LoginValues = z.infer<typeof schema>;

export default function LoginPage() {
  const router = useRouter();
  const form = useForm<LoginValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: "admin@customersupportteam.com",
      password: "ChangeMe@123"
    }
  });

  const login = useMutation({
    mutationFn: (values: LoginValues) => api.login(values.email, values.password),
    onSuccess: (data) => {
      setToken(data.token);
      router.push("/dashboard");
    }
  });

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-8">
      <div className="w-full max-w-5xl overflow-hidden rounded-lg border border-border bg-white shadow-panel">
        <div className="grid md:grid-cols-[1fr_420px]">
          <section className="flex min-h-[560px] flex-col justify-between bg-primary p-8 text-white">
            <div>
              <div className="mb-8 grid size-12 place-items-center rounded-md bg-white/15">
                <Headphones />
              </div>
              <p className="text-sm font-semibold uppercase tracking-wide text-emerald-100">Customer Support Team</p>
              <h1 className="mt-3 max-w-xl text-4xl font-semibold leading-tight">Customer Support Team</h1>
              <p className="mt-4 max-w-xl text-base text-emerald-50">
                Secure call center operations for inbound IVR, Natasha AI assistance, live agent handling, complaints, callbacks, and reporting.
              </p>
            </div>
            <div className="grid gap-3 text-sm text-emerald-50 sm:grid-cols-3">
              <div className="rounded-md border border-white/20 p-3">JWT auth</div>
              <div className="rounded-md border border-white/20 p-3">RBAC dashboards</div>
              <div className="rounded-md border border-white/20 p-3">Webhook safety</div>
            </div>
          </section>
          <section className="p-6 sm:p-8">
            <div className="mb-8 flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-md bg-emerald-50 text-primary">
                <ShieldCheck size={20} />
              </div>
              <div>
                <h2 className="text-xl font-semibold">Sign in</h2>
                <p className="text-sm text-muted-foreground">Use the development admin after seeding.</p>
              </div>
            </div>
            <Card className="border-0 p-0 shadow-none">
              <form className="space-y-4" onSubmit={form.handleSubmit((values) => login.mutate(values))}>
                <label className="block text-sm font-medium">
                  Email
                  <Input className="mt-2" {...form.register("email")} />
                  {form.formState.errors.email ? <span className="mt-1 block text-xs text-red-600">{form.formState.errors.email.message}</span> : null}
                </label>
                <label className="block text-sm font-medium">
                  Password
                  <Input className="mt-2" type="password" {...form.register("password")} />
                  {form.formState.errors.password ? <span className="mt-1 block text-xs text-red-600">{form.formState.errors.password.message}</span> : null}
                </label>
                {login.error ? <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{login.error.message}</p> : null}
                <Button className="w-full" disabled={login.isPending}>
                  {login.isPending ? "Signing in..." : "Open dashboard"}
                </Button>
              </form>
            </Card>
          </section>
        </div>
      </div>
    </main>
  );
}
