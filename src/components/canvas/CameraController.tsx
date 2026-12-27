import React, { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useStore } from '../../store/useStore';
import { CAMERA_CONFIG } from '../../config/performance';
import { getResponsiveValue } from '../../utils/responsiveUtils';

const tempSpherical = new THREE.Spherical();
const targetSpherical = new THREE.Spherical();
const tmpV = new THREE.Vector3();

const normalizeAngle = (a: number) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
};

/**
 * CameraController - 仅处理无视频照片特写的平滑推近与关闭后的平滑归位
 * 爆炸相机摆动已移除（不眩晕、不与 OrbitControls 打架）
 */
export const CameraController: React.FC = () => {
    const activePhoto = useStore((s) => s.activePhoto);
    const { camera } = useThree();

    const targetPos = useRef(new THREE.Vector3());
    const targetLook = useRef(new THREE.Vector3());
    const offset = useRef(new THREE.Vector3());
    const currentQ = useRef(new THREE.Quaternion());
    const targetQ = useRef(new THREE.Quaternion());
    const qPhoto = useRef(new THREE.Quaternion());
    const euler = useRef(new THREE.Euler());
    const defaultPos = useRef(new THREE.Vector3(...(getResponsiveValue(CAMERA_CONFIG.default.position) as [number, number, number])));
    const defaultLook = useRef(new THREE.Vector3(...CAMERA_CONFIG.default.lookAt));

    const sphereAnim = useRef({
        active: false,
        theta: 0,
        phi: 0,
        radius: 0,
        targetTheta: 0,
        targetPhi: 0,
        phase: 'rotating' as 'rotating' | 'zooming',
    });
    const hadActive = useRef(false);
    const closeTime = useRef<number | null>(null);
    const prevActiveRef = useRef<typeof activePhoto>(null);

    React.useEffect(() => {
        const onResize = () => {
            const p = getResponsiveValue(CAMERA_CONFIG.default.position);
            defaultPos.current.set(p[0], p[1], p[2]);
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    useFrame((state, delta) => {
        const dt = Math.min(delta, 0.05);
        const sAnim = sphereAnim.current;

        if (!activePhoto) {
            sAnim.active = false;
            sAnim.phase = 'rotating';
            prevActiveRef.current = null;

            // 若处于爆炸还原动画中，相机归位由 Experience 接管
            if (useStore.getState().isExploded) {
                hadActive.current = false;
                closeTime.current = null;
                return;
            }

            if (hadActive.current) {
                if (closeTime.current === null) closeTime.current = state.clock.elapsedTime;
                const elapsedClose = state.clock.elapsedTime - closeTime.current;
                if (elapsedClose < CAMERA_CONFIG.transition.returnAnimationDuration) {
                    const damp = 1 - Math.exp(-CAMERA_CONFIG.transition.returnDampingSpeed * dt);
                    state.camera.position.lerp(defaultPos.current, damp);
                    currentQ.current.copy(state.camera.quaternion);
                    state.camera.lookAt(defaultLook.current);
                    targetQ.current.copy(state.camera.quaternion);
                    state.camera.quaternion.copy(currentQ.current).slerp(targetQ.current, damp);
                } else {
                    hadActive.current = false;
                    closeTime.current = null;
                    useStore.getState().setResetLock(false);
                }
            }
            return;
        }

        if (useStore.getState().isExploded) {
            // 爆炸照片墙特写：卡片自身飞到镜头前，镜头保持稳定不穿模
            useStore.getState().setResetLock(false);
            return;
        }

        hadActive.current = true;
        closeTime.current = null;

        const isNew = prevActiveRef.current?.instanceId !== activePhoto.instanceId;
        if (isNew) {
            prevActiveRef.current = activePhoto;
            tempSpherical.setFromVector3(state.camera.position);
            sAnim.theta = tempSpherical.theta;
            sAnim.phi = tempSpherical.phi;
            sAnim.radius = tempSpherical.radius;
            tmpV.set(activePhoto.position[0], activePhoto.position[1], activePhoto.position[2]);
            targetSpherical.setFromVector3(tmpV);
            sAnim.targetTheta = targetSpherical.theta;
            sAnim.targetPhi = targetSpherical.phi;
            sAnim.active = true;
            sAnim.phase = 'rotating';
        }

        const [px, py, pz] = activePhoto.position;
        const [rx, ry, rz] = activePhoto.rotation;
        targetLook.current.set(px, py, pz);
        euler.current.set(rx, ry, rz);
        qPhoto.current.setFromEuler(euler.current);
        offset.current.set(0, 0, CAMERA_CONFIG.photoView.distance).applyQuaternion(qPhoto.current);
        targetPos.current.copy(targetLook.current).add(offset.current);

        if (sAnim.active && sAnim.phase === 'rotating') {
            const damp = 1 - Math.exp(-4.5 * dt);
            sAnim.theta += normalizeAngle(sAnim.targetTheta - sAnim.theta) * damp;
            sAnim.phi += (sAnim.targetPhi - sAnim.phi) * damp;
            sAnim.phi = THREE.MathUtils.clamp(sAnim.phi, 0.12, Math.PI - 0.12);

            tempSpherical.set(sAnim.radius, sAnim.phi, sAnim.theta);
            state.camera.position.setFromSpherical(tempSpherical);
            state.camera.lookAt(0, 0.8, 0);

            const dTheta = Math.abs(normalizeAngle(sAnim.targetTheta - sAnim.theta));
            const dPhi = Math.abs(sAnim.targetPhi - sAnim.phi);
            if (dTheta < 0.03 || Math.hypot(dTheta, dPhi) < 0.06) {
                sAnim.phase = 'zooming';
            }
        } else {
            const damp = 1 - Math.exp(-CAMERA_CONFIG.photoView.dampingSpeed * dt);
            state.camera.position.lerp(targetPos.current, damp);
            currentQ.current.copy(state.camera.quaternion);
            state.camera.lookAt(targetLook.current);
            targetQ.current.copy(state.camera.quaternion);
            state.camera.quaternion.copy(currentQ.current).slerp(targetQ.current, damp);
        }
    });

    return null;
};

export default CameraController;
