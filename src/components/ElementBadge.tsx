import React from 'react';
import { ElementType } from '../types';
import { ELEMENT_META } from '../data/seedData';

export const ElementBadge: React.FC<{ element: ElementType }> = ({ element }) => {
  const meta = ELEMENT_META[element] || ELEMENT_META['通用'];
  return (
    <span
      className="tag"
      style={{
        color: meta.color,
        background: meta.bg,
        borderColor: meta.border,
      }}
    >
      {element}
    </span>
  );
};
