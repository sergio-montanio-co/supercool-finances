import { Link } from 'react-router';

import { Button } from '@/components/atoms/ui/button';

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">No such page</h1>
      <p className="text-sm text-muted-foreground">
        Nothing is posted here.
      </p>
      <Button asChild variant="outline">
        <Link to="/">Back to overview</Link>
      </Button>
    </div>
  );
}
