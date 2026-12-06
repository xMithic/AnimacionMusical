/* Escena 3D · imports (three.js desde CDN vía importmap) (se concatena con las demás partes de scene/ en un único módulo; ver README) */
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MMDLoader} from 'three/addons/loaders/MMDLoader.js';
import {TransformControls} from 'three/addons/controls/TransformControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
