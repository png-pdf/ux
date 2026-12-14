import React from 'react';
import {createRoot} from 'react-dom/client';
import {MantineProvider} from '@mantine/core';
import {App,theme} from './src.jsx';
createRoot(document.getElementById('root')).render(<MantineProvider theme={theme} forceColorScheme="light"><App/></MantineProvider>);
