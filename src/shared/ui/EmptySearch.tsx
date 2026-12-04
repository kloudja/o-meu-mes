import { Button } from './Button';
import { appText } from '../i18n/pt-PT';

export function EmptySearch({ onClear, headingLevel = 2 }: { onClear: () => void; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  return (
    <div className="empty">
      <Heading>{appText.noResults}</Heading>
      <Button variant="text" onClick={onClear}>
        {appText.clearSearch}
      </Button>
    </div>
  );
}
