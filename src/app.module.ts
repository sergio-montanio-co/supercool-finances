import { Module } from '@nestjs/common';

import { AppConfigModule } from './shared/config';

@Module({
  imports: [AppConfigModule.forRoot()],
  controllers: [],
  providers: [],
})
export class AppModule {}
