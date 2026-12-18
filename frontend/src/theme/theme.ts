import { createTheme, type PaletteMode } from '@mui/material/styles';

const palettes = {
  light: {
    primary: '#0bb8d4', primaryLight: '#16d0e8', primaryDark: '#0891b2',
    secondary: '#0ea5e9',
    bg: '#f6fdfe', paper: '#ffffff',
    text: '#0b2530', text2: '#3e5862', disabled: '#98aeb5',
    divider: '#dcf1f5', border: '#bfe0e7',
    success: '#10b981', warning: '#f59e0b', error: '#ef4444', info: '#0ea5e9',
    hover: 'rgba(22,208,232,0.07)', selected: 'rgba(22,208,232,0.12)',
  },
  dark: {
    primary: '#8b8cff', primaryLight: '#a5a6ff', primaryDark: '#6366f1',
    secondary: '#22d3ee',
    bg: '#07080f', paper: '#0f111c',
    text: '#f5f6ff', text2: '#c5c9e0', disabled: '#9299b5',
    divider: '#1f2336', border: '#2d3250',
    success: '#34d399', warning: '#fbbf24', error: '#f87171', info: '#38bdf8',
    hover: 'rgba(139,140,255,0.08)', selected: 'rgba(139,140,255,0.15)',
  },
} as const;

const FONT = "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif";

export const getTheme = (mode: PaletteMode) => {
  const p = palettes[mode];
  return createTheme({
    palette: {
      mode,
      primary: { main: p.primary, light: p.primaryLight, dark: p.primaryDark, contrastText: '#ffffff' },
      secondary: { main: p.secondary, contrastText: '#ffffff' },
      success: { main: p.success },
      warning: { main: p.warning },
      error: { main: p.error },
      info: { main: p.info },
      background: { default: p.bg, paper: p.paper },
      text: { primary: p.text, secondary: p.text2, disabled: p.disabled },
      divider: p.divider,
      action: { hover: p.hover, selected: p.selected },
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: FONT,
      fontSize: 14,
      h1: { fontWeight: 800, letterSpacing: '-0.03em' },
      h2: { fontWeight: 800, letterSpacing: '-0.025em' },
      h3: { fontWeight: 800, letterSpacing: '-0.02em' },
      h4: { fontWeight: 800, letterSpacing: '-0.02em' },
      h5: { fontWeight: 700, letterSpacing: '-0.015em' },
      h6: { fontWeight: 700, letterSpacing: '-0.01em' },
      subtitle1: { fontWeight: 600 },
      body1: { fontWeight: mode === 'light' ? 500 : 400 },
      body2: { fontWeight: mode === 'light' ? 500 : 400 },
      button: { textTransform: 'none', fontWeight: 650, letterSpacing: '0.005em' },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: { body: { backgroundColor: p.bg } },
      },
      MuiPaper: {
        styleOverrides: { root: { backgroundImage: 'none' } },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            border: `1px solid ${p.divider}`,
            boxShadow: 'var(--gn-shadow-sm)',
            borderRadius: 16,
            transition: 'box-shadow .2s ease, transform .2s ease, border-color .2s ease',
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 10,
            fontWeight: 650,
            transition: 'transform .15s ease, box-shadow .2s ease, background .2s ease',
            '&:active': { transform: 'scale(0.98)' },
          },
          outlined: { borderWidth: 1.5, '&:hover': { borderWidth: 1.5 } },
          sizeLarge: { padding: '11px 22px', fontSize: 15 },
        },
        variants: [
          {
            props: { variant: 'contained', color: 'primary' },
            style: {
              background: 'var(--gn-gradient)',
              boxShadow: 'var(--gn-shadow-primary)',
              '&:hover': { background: 'var(--gn-gradient)', filter: 'brightness(1.07)', boxShadow: 'var(--gn-shadow-primary)' },
              '&.Mui-disabled': { background: p.divider, boxShadow: 'none' },
            },
          },
        ],
      },
      MuiIconButton: {
        styleOverrides: { root: { transition: 'background .15s ease, transform .15s ease, color .15s ease' } },
      },
      MuiTextField: { defaultProps: { variant: 'outlined' } },
      MuiOutlinedInput: {
        styleOverrides: { root: { borderRadius: 10 } },
      },
      MuiChip: {
        styleOverrides: { root: { fontWeight: 600, borderRadius: 8 } },
      },
      MuiTooltip: {
        defaultProps: { arrow: true },
        styleOverrides: {
          tooltip: { backgroundColor: mode === 'dark' ? '#1b1f31' : '#0b2530', fontSize: 12, fontWeight: 600, padding: '6px 10px', borderRadius: 8 },
          arrow: { color: mode === 'dark' ? '#1b1f31' : '#0b2530' },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: { borderRadius: 14, border: `1px solid ${p.divider}`, boxShadow: 'var(--gn-shadow-lg)', marginTop: 6 },
          list: { padding: 6 },
        },
      },
      MuiMenuItem: {
        styleOverrides: { root: { borderRadius: 8, fontSize: 14, minHeight: 38 } },
      },
      MuiDialog: {
        styleOverrides: { paper: { borderRadius: 24, overflow: 'hidden', border: `1px solid ${p.divider}`, boxShadow: 'var(--gn-shadow-lg)' } },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: {
            position: 'relative', padding: '20px 24px', fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em',
            color: mode === 'light' ? '#ffffff' : p.text,
            background: 'var(--gn-gradient)',
            ...(mode === 'dark' ? { background: 'var(--gn-gradient-soft)', borderBottom: `1px solid ${p.divider}` } : {}),
          },
        },
      },
      MuiDialogContent: {
        styleOverrides: { root: { padding: '22px 24px !important' } },
      },
      MuiDialogActions: {
        styleOverrides: {
          root: {
            padding: '14px 24px', gap: 8, borderTop: `1px solid ${p.divider}`, backgroundColor: mode === 'light' ? '#f7fcfd' : '#141725',
            '& .MuiButton-root': { minHeight: 42, paddingLeft: 20, paddingRight: 20, borderRadius: 12, fontWeight: 750 },
            '& .MuiButton-text': { border: `1.5px solid ${p.border}` },
          },
        },
      },
      MuiBackdrop: {
        styleOverrides: { root: { '&:not(.MuiBackdrop-invisible)': { backgroundColor: 'rgba(8,12,28,.45)', backdropFilter: 'blur(4px)' } } },
      },
      MuiAlert: {
        styleOverrides: { root: { borderRadius: 12, alignItems: 'center' } },
      },
      MuiTableCell: {
        styleOverrides: { root: { borderColor: p.divider } },
      },
      MuiTab: {
        styleOverrides: { root: { textTransform: 'none', fontWeight: 650 } },
      },
      MuiSwitch: {
        styleOverrides: { root: { padding: 8 }, track: { borderRadius: 11 } },
      },
    },
  });
};
