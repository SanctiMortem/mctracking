/** R-K9 (3): "Agree and connect" stays disabled until the unticked box is ticked. */
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
import { fireEvent, render } from '@testing-library/react-native';

import { ConnectKeySheet } from '@/components/legal/ConnectKeySheet';

describe('ConnectKeySheet', () => {
  it('needs the box ticked before Agree and connect works', () => {
    const onAgree = jest.fn();
    const r = render(
      <ConnectKeySheet provider="deepgram" visible busy={false} error={null} onAgree={onAgree} onCancel={() => {}} />,
    );
    const box = r.getByRole('checkbox');
    expect(box.props.accessibilityState).toEqual({ checked: false });
    fireEvent.press(r.getByText('legal.agreeAndConnect'));
    expect(onAgree).not.toHaveBeenCalled();
    fireEvent.press(box);
    fireEvent.press(r.getByText('legal.agreeAndConnect'));
    expect(onAgree).toHaveBeenCalledTimes(1);
    expect(r.getByText('legal.deepgramTerms')).toBeTruthy();
  });
});
