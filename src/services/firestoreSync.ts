import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { Album, EditingProfile, Project } from '../types/studio';

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
}

export async function syncUserProfileToFirestore(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) return;
  const uid = safeId(user.uid);
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: (user.displayName || user.email.split('@')[0]).slice(0, 120),
        email: user.email.slice(0, 200),
        studioName: 'STUDIOFLOW AI',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: (user.displayName || user.email.split('@')[0]).slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncProjectToFirestore(project: Project): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || project.ownerId !== user.uid) return;
  const id = safeId(project.id);
  const path = `projects/${id}`;
  try {
    const ref = doc(db, 'projects', id);
    const existing = await getDoc(ref);
    const payload = {
      id,
      ownerId: user.uid,
      name: project.name.slice(0, 160),
      clientRef: project.clientRef.slice(0, 120),
      eventCategory: project.eventCategory,
      eventTradition: project.eventTradition,
      eventDate: project.eventDate.slice(0, 40),
      status: project.status,
      editingProfileId: (project.editingProfileId ?? '').slice(0, 128),
      assetCount: Math.max(0, Math.round(project.assetCount)),
      processedCount: Math.max(0, Math.round(project.processedCount)),
      failedCount: Math.max(0, Math.round(project.failedCount)),
      storageBytes: Math.max(0, Math.round(project.storageBytes)),
      printWidthIn: Math.min(60, Math.max(4, project.printSpecs.widthIn)),
      printHeightIn: Math.min(60, Math.max(4, project.printSpecs.heightIn)),
      printDpi: Math.min(600, Math.max(150, Math.round(project.printSpecs.dpi))),
      bleedIn: Math.min(1, Math.max(0, project.printSpecs.bleedIn)),
      safeMarginIn: Math.min(2, Math.max(0, project.printSpecs.safeMarginIn)),
      gutterIn: Math.min(2, Math.max(0, project.printSpecs.gutterIn)),
      colorProfile: project.printSpecs.colorProfile.slice(0, 64),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else if (existing.data().status !== 'completed') {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncAlbumToFirestore(album: Album): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || album.ownerId !== user.uid) return;
  const projectId = safeId(album.projectId);
  const albumId = safeId(album.id);
  const path = `projects/${projectId}/albums/${albumId}`;
  try {
    const ref = doc(db, 'projects', projectId, 'albums', albumId);
    const existing = await getDoc(ref);
    const payload = {
      id: albumId,
      ownerId: user.uid,
      projectId,
      title: album.title.slice(0, 160),
      sheetCount: Math.min(200, Math.max(0, album.sheets.length)),
      widthIn: Math.min(60, Math.max(4, album.widthIn)),
      heightIn: Math.min(60, Math.max(4, album.heightIn)),
      dpi: Math.min(600, Math.max(150, Math.round(album.dpi))),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, {
        title: payload.title,
        sheetCount: payload.sheetCount,
        widthIn: payload.widthIn,
        heightIn: payload.heightIn,
        dpi: payload.dpi,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncProfileToFirestore(profile: EditingProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || profile.ownerId !== user.uid) return;
  const id = safeId(profile.id);
  const path = `editingProfiles/${id}`;
  try {
    const ref = doc(db, 'editingProfiles', id);
    const existing = await getDoc(ref);
    const payload = {
      id,
      ownerId: user.uid,
      name: profile.name.slice(0, 120),
      category: profile.category.slice(0, 60),
      description: profile.description.slice(0, 500),
      exposureBias: Math.min(2, Math.max(-2, profile.exposureBias)),
      contrast: Math.min(2, Math.max(0.5, profile.contrast)),
      temperatureShift: Math.min(1, Math.max(-1, profile.temperatureShift)),
      tintShift: Math.min(1, Math.max(-1, profile.tintShift)),
      saturation: Math.min(1.8, Math.max(0.5, profile.saturation)),
      sharpening: Math.min(3, Math.max(0, profile.sharpening)),
      vignette: Math.min(1, Math.max(0, profile.vignette)),
      preserveNaturalSkin: profile.preserveNaturalSkin,
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
