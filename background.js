/* Sniff — service worker. Sniff does its work inside the X tab; this only handles Pro:
   license renewals, and the key the Syfer site hands over after checkout. */
importScripts('syfer-pro.js');
self.SyferPro.listen();
