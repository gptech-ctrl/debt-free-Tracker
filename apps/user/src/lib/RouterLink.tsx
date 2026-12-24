import { Link, type LinkProps } from 'react-router-dom';
import type { TabLinkProps } from '@dft/ui';

/** The router's link in the shape the ui package's components take. */
export function RouterLink({ href, ...rest }: TabLinkProps) {
  return <Link to={href} {...(rest as Omit<LinkProps, 'to'>)} />;
}
