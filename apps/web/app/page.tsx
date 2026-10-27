import Link from "next/link";
import { KeyRoundIcon, ScanFaceIcon, ShieldCheckIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const features = [
  {
    icon: ScanFaceIcon,
    title: "Login facial",
    description:
      "O reconhecimento roda no seu navegador. Só um vetor numérico do rosto vai para o servidor.",
  },
  {
    icon: KeyRoundIcon,
    title: "PIN de reserva",
    description:
      "Se a câmera falhar ou o rosto não for reconhecido, entre com seu PIN.",
  },
  {
    icon: ShieldCheckIcon,
    title: "Senhas cifradas",
    description: "Cada senha é guardada com AES-256-GCM e só você vê as suas.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-svh max-w-4xl flex-col items-center justify-center gap-10 px-6 py-16">
      <div className="flex flex-col items-center gap-4 text-center">
        <Badge variant="secondary">Cofre de senhas</Badge>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          EntryFace
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Guarde suas senhas e entre no cofre usando o rosto.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild size="lg">
            <Link href="/login">Entrar</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/register">Criar conta</Link>
          </Button>
        </div>
      </div>

      <div className="grid w-full gap-4 sm:grid-cols-3">
        {features.map(({ icon: Icon, title, description }) => (
          <Card key={title}>
            <CardHeader>
              <Icon className="size-6 text-primary" aria-hidden />
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))}
      </div>
    </main>
  );
}
