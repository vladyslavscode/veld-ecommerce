import { Button } from "./button";
import { WarningIcon } from "./icons";

export function ErrorState({
  title,
  message,
  onRetry,
  as: Heading = "h2",
}: {
  title: string;
  message: string;
  onRetry: () => void;
  as?: "h1" | "h2" | "h3";
}) {
  return (
    <div role="alert" className="py-8">
      <Heading className="type-display flex items-center gap-3 text-28">
        <span className="text-danger">
          <WarningIcon />
        </span>
        {title}
      </Heading>
      <p className="mt-3 max-w-[66ch] text-ink-2">{message}</p>
      <Button className="mt-6" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
