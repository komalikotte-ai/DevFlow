import {Router} from 'express';
import {z} from 'zod';
import {prisma} from '../lib/prisma';
import {requireAuth} from '../middleware/auth';
import {validate} from '../middleware/validate';
import {asyncHandler} from '../utils/asyncHandler';
const widgets=['stats','velocity','status','myTasks','activeSprints','recentCommits','topContributors'] as const;
const preferenceSchema=z.object({visibleWidgets:z.array(z.enum(widgets)).max(widgets.length).refine(v=>new Set(v).size===v.length,'Widgets must be unique')});
export const dashboardPreferencesRouter=Router();
dashboardPreferencesRouter.get('/dashboard/preferences',requireAuth,asyncHandler(async(req,res)=>{
 const preference=await prisma.dashboardPreference.findUnique({where:{userId:req.user!.id}});
 res.json({visibleWidgets:preference?.visibleWidgets??[...widgets]});
}));
dashboardPreferencesRouter.put('/dashboard/preferences',requireAuth,validate(preferenceSchema),asyncHandler(async(req,res)=>{
 const preference=await prisma.dashboardPreference.upsert({where:{userId:req.user!.id},create:{userId:req.user!.id,visibleWidgets:req.body.visibleWidgets},update:{visibleWidgets:req.body.visibleWidgets}});
 res.json({visibleWidgets:preference.visibleWidgets,updatedAt:preference.updatedAt});
}));
