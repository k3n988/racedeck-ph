import React from 'react';
import { Image, View, pdf } from '@react-pdf/renderer';
import { describe, expect, it } from 'vitest';
import { CertificateTemplate } from './certificate-template';
import { CERTIFICATE_LOGO_SIZE, CERTIFICATE_NAME_FONT_SIZE, fitParticipantNameFontSize } from './layout';

describe('certificate PDF export', () => {
  it('renders every font offered by the editor with a real participant name', async () => {
    for (const fontFamily of ['Inter', 'Playfair Display', 'Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Geist Sans', 'Geist Mono'] as const) {
      const document = <CertificateTemplate data={{
        participant: 'María Santos',
        event: 'RaceDeck QA Event',
        category: '5K',
        date: 'Dec 10, 2026',
        bib: '',
        finishTime: '',
        rank: '',
        reference: 'CERT-QA-1',
        verification: 'qa-token',
        organizer: 'RaceDeck',
        signature: '',
        contentOverrides: { participantName: 'Sample Participant Name' },
        elementProperties: { participantName: { fontFamily, fontWeight: 'bold' } },
      }} />;
      const blob = await pdf(document).toBlob();
      expect(blob.size).toBeGreaterThan(1000);
    }
  });

  it('exports the dynamic recognition line and subdued RaceDeck footer', async () => {
    const document = CertificateTemplate({ data: {
      participant: 'Sample Runner', event: 'Bacolod City Night Run 2026', category: '10K', date: 'September 21, 2026',
      venue: 'Bacolod City Government Center', bib: '', finishTime: '', rank: '', reference: 'CERT-QA-6', verification: 'qa-token',
      organizer: 'RaceDeck', signature: '', presentation: 'Proudly presented to', recognition: 'For participating in the Bacolod City Night Run 2026',
    } });
    const page = React.Children.only(document.props.children) as React.ReactElement<{ children: React.ReactNode }>;
    const texts = React.Children.toArray(page.props.children).filter(React.isValidElement) as React.ReactElement<{ children?: React.ReactNode; style: unknown }>[];
    expect(texts.some((item) => item.props.children === 'For participating in the Bacolod City Night Run 2026')).toBe(true);
    const footer = texts.find((item) => Array.isArray(item.props.children) && item.props.children.includes('Powered by '));
    expect(footer).toBeDefined();
    expect(texts.some((item) => JSON.stringify(item.props.style).includes('"top":"63%"') && JSON.stringify(item.props.style).includes('"width":"60%"'))).toBe(true);
    expect((await pdf(document).toBlob()).size).toBeGreaterThan(1000);
  });

  it('keeps both logos in their original shapes despite legacy crop zoom', async () => {
    const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAmSURBVChTY2AgFvxfyvAfHeOVRFGELoiiAF0AHRM2gSgFuBSBxAEDhHlLRklWzQAAAABJRU5ErkJggg==';
    const data = {
      participant: 'Sample Participant', event: 'RaceDeck QA Event', category: '5K', date: 'Dec 11, 2026',
      bib: '', finishTime: '', rank: '', reference: 'CERT-QA-2', verification: 'qa-token',
      organizer: 'RaceDeck', signature: '', eventLogo: logo, organizerLogo: logo,
      elementProperties: {
        eventLogo: { width: 24, height: 12, cropZoom: 4, cropX: 0 },
        organizerLogo: { width: 24, height: 12, cropZoom: 4, cropX: 100 },
      },
    };
    const document = CertificateTemplate({ data });
    const page = React.Children.only(document.props.children) as React.ReactElement<{ children: React.ReactNode }>;
    const logos = React.Children.toArray(page.props.children).filter((child) => React.isValidElement(child) && child.type === Image) as React.ReactElement<{ style: unknown }>[];
    expect(logos).toHaveLength(2);
    for (const renderedLogo of logos) {
      const styles = JSON.stringify(renderedLogo.props.style);
      expect(styles).toContain('"objectFit":"contain"');
      expect(styles).toContain('"height":"12%"');
      expect(styles).not.toContain('cover');
      expect(styles).not.toContain('scale(');
    }
    expect((await pdf(<CertificateTemplate data={data} />).toBlob()).size).toBeGreaterThan(1000);
  });

  it.each([
    ['circle', 1], ['square', 1], ['rectangle', 4 / 3],
  ] as const)('exports both logos with the %s crop shape', async (shape, aspect) => {
    const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAmSURBVChTY2AgFvxfyvAfHeOVRFGELoiiAF0AHRM2gSgFuBSBxAEDhHlLRklWzQAAAABJRU5ErkJggg==';
    const data = {
      participant: 'Sample Participant', event: 'RaceDeck QA Event', category: '5 km', date: 'Dec 11, 2026',
      bib: '', finishTime: '', rank: '', reference: 'CERT-QA-SHAPE', verification: 'qa-token',
      organizer: 'RaceDeck', signature: '', eventLogo: logo, organizerLogo: logo,
      elementProperties: {
        eventLogo: { width: 24, height: 12, logoCropShape: shape },
        organizerLogo: { width: 24, height: 12, logoCropShape: shape },
      },
    };
    const document = CertificateTemplate({ data });
    const page = React.Children.only(document.props.children) as React.ReactElement<{ children: React.ReactNode }>;
    const logos = React.Children.toArray(page.props.children).filter((child) => React.isValidElement(child) && child.type === Image) as React.ReactElement<{ style: unknown }>[];
    expect(logos).toHaveLength(2);
    for (const logoElement of logos) {
      const styles = logoElement.props.style as Array<Record<string, unknown>>;
      const frame = styles.find((style) => typeof style.width === 'string' && typeof style.minHeight === 'string');
      expect(frame).toBeDefined();
      const renderedAspect = Number.parseFloat(frame?.width as string) / Number.parseFloat(frame?.minHeight as string) * 842 / 595;
      expect(renderedAspect).toBeCloseTo(aspect, 2);
      expect(JSON.stringify(styles)).toContain('"objectFit":"contain"');
      if (shape === 'circle') expect(JSON.stringify(styles)).toContain('"borderRadius":1000');
    }
    expect((await pdf(<CertificateTemplate data={data} />).toBlob()).size).toBeGreaterThan(1000);
  });

  it('renders a single contained logo at the shared default size and fits a long name', async () => {
    const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAmSURBVChTY2AgFvxfyvAfHeOVRFGELoiiAF0AHRM2gSgFuBSBxAEDhHlLRklWzQAAAABJRU5ErkJggg==';
    const participant = 'Alexandra Maria Sophia Del Rosario Villanueva Fernandez';
    const data = { participant, event: 'RaceDeck QA Event', category: '5K', date: 'Dec 11, 2026', bib: '', finishTime: '', rank: '', reference: 'CERT-QA-3', verification: 'qa-token', organizer: 'RaceDeck', signature: '', eventLogo: logo };
    const document = CertificateTemplate({ data });
    const page = React.Children.only(document.props.children) as React.ReactElement<{ children: React.ReactNode }>;
    const children = React.Children.toArray(page.props.children).filter(React.isValidElement) as React.ReactElement<{ src?: string; style: unknown; children?: React.ReactNode }>[];
    const logos = children.filter((child) => child.type === Image && child.props.src === logo);
    expect(logos).toHaveLength(1);
    expect(JSON.stringify(logos[0].props.style)).toContain(`"width":"${CERTIFICATE_LOGO_SIZE.width}%"`);
    expect(JSON.stringify(logos[0].props.style)).toContain(`"height":"${CERTIFICATE_LOGO_SIZE.height}%"`);
    const name = children.find((child) => child.props.children === participant);
    expect(JSON.stringify(name?.props.style)).toContain(`"fontSize":${fitParticipantNameFontSize(participant, CERTIFICATE_NAME_FONT_SIZE)}`);
    expect((await pdf(<CertificateTemplate data={data} />).toBlob()).size).toBeGreaterThan(1000);
  });

  it('exports wide, transparent square, and circular-seal source images without a shape mask', async () => {
    const sources = [
      'iVBORw0KGgoAAAANSUhEUgAAABgAAAAGCAYAAADZq14TAAAAFUlEQVR4nGP4WSz2n5aYYdSC4W8BAAsUaKCFOzV2AAAAAElFTkSuQmCC',
      'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAHklEQVR4nGP4WSzGQAomSTG6hv8E8KgG+migTUwDADMZGPAsLZsQAAAAAElFTkSuQmCC',
      'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAK0lEQVR4nGP4WSzGQArGJvgfDePUgK4Qq0ayNRBSDNc0iDXQPpTIijiiMABp3yjgb/njSAAAAABJRU5ErkJggg==',
    ];
    for (const source of sources) {
      const eventLogo = `data:image/png;base64,${source}`;
      const data = { participant: 'Sample Participant', event: 'RaceDeck QA Event', category: '5K', date: 'Dec 11, 2026', bib: '', finishTime: '', rank: '', reference: 'CERT-QA-4', verification: 'qa-token', organizer: 'RaceDeck', signature: '', eventLogo };
      const document = CertificateTemplate({ data });
      const page = React.Children.only(document.props.children) as React.ReactElement<{ children: React.ReactNode }>;
      const images = React.Children.toArray(page.props.children).filter((child) => React.isValidElement(child) && child.type === Image) as React.ReactElement<{ src: string; style: unknown }>[];
      expect(images).toHaveLength(1);
      expect(images[0].props.src).toBe(eventLogo);
      expect(JSON.stringify(images[0].props.style)).toContain('"objectFit":"contain"');
      expect((await pdf(<CertificateTemplate data={data} />).toBlob()).size).toBeGreaterThan(1000);
    }
  });

  it('uses a custom uploaded certificate as the full background without default logos or headings', async () => {
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAGCAYAAADZq14TAAAAFUlEQVR4nGP4WSz2n5aYYdSC4W8BAAsUaKCFOzV2AAAAAElFTkSuQmCC';
    const data = { participant: 'Sample Participant', event: 'RaceDeck QA Event', category: '5K', date: 'Dec 11, 2026', bib: '', finishTime: '', rank: '', reference: 'CERT-QA-5', verification: 'qa-token', organizer: 'RaceDeck', signature: '', backgroundReference: image, eventLogo: image, organizerLogo: image, templateMode: 'custom' as const };
    const document = CertificateTemplate({ data });
    const page = React.Children.only(document.props.children) as React.ReactElement<{ children: React.ReactNode }>;
    const children = React.Children.toArray(page.props.children).filter(React.isValidElement) as React.ReactElement<{ children?: React.ReactNode; style: unknown }>[];
    expect(children.filter((child) => child.type === Image)).toHaveLength(1);
    expect(children.filter((child) => child.type === View)).toHaveLength(0);
    expect(JSON.stringify(children.find((child) => child.type === Image)?.props.style)).toContain('"objectFit":"contain"');
    expect(children.some((child) => child.props.children === 'Sample Participant')).toBe(true);
    expect(children.some((child) => child.props.children === 'RaceDeck QA Event')).toBe(false);
    expect((await pdf(<CertificateTemplate data={data} />).toBlob()).size).toBeGreaterThan(1000);
  });
});
